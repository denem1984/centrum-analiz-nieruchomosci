import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { buildCityPlanUrl, loadCityPlans, parseCityPlans } from "../app/js/modules/dzialki/mpzp-city.js";
import { citySource } from "../app/js/modules/dzialki/mpzp-local-sources.js";
import { addParcelPlans, loadParcelMpzp, mergeParcelPlans, parcelPlanLines } from "../app/js/modules/dzialki/mpzp-parcel.js";
import { registeredMapUrl } from "../app/js/modules/dzialki/mpzp-municipal.js";
import { buildPlanningGetMapUrl, loadMpzp } from "../app/js/modules/dzialki/planning-services.js";
import { mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { isAllowedPlanningRequest } from "../scripts/planning-allowlist.mjs";

const city = citySource("026401"), signal = new AbortController().signal, parcelId = "026401_1.0001.1";
const square = (e, n, width, height = width) => [[e, n], [e + width, n], [e + width, n + height], [e, n + height], [e, n]];
const geometry = { type: "Polygon", coordinates: [square(1000, 2000, 100)] };
const attributes = (title, number, more = {}) => ({ TYTUL: title, DOKUMENT_UCHWALAJACY: number && JSON.stringify({ numeridentyfikacyjny: number, lacze: "https://example.org/" + number }),
  OBOWIAZUJEOD: "2020-01-02", POCZATEKWERSJIOBIEKTU: "2025-11-28T10:25:24Z", STATUS_NAZWA: "prawnie wiążący lub realizowany",
  RYSUNKI: JSON.stringify([{ lacze: "https://example.org/a.tif", legenda: "https://example.org/a.png" }, { legenda: "https://example.org/a.png" }, { legenda: "javascript:x" }]), ...more });
const feature = (values, ring) => ({ attributes: values, geometry: { rings: [ring] } });
const server = ({ inForce = [], draft = [], pending = [], broken, calls = [] } = {}) => async url => {
  calls.push(url);
  assert.equal(isAllowedPlanningRequest(url, "GET"), true, url);
  const layer = Object.entries(city.planLayers).find(([, id]) => url.startsWith(city.server + "/" + id + "/query"))?.[0];
  if (!layer) return url.includes("/api/dzinfo") ? Response.json({}) : new Response(null, { status: 404 });
  if (layer === broken) return Response.json({ error: { code: 500 } });
  return Response.json({ features: { inForce, draft, pending }[layer] });
};
const area = settings => loadParcelMpzp({ geometry, point: { lng: 1050, lat: 2050 }, parcelId, signal, retryDelay: 0, loadProjection: async () => point => point, fetchImpl: server(settings) });

test("plan z usługi miasta ma uchwałę, datę i legendę, a projekt nie udaje planu obowiązującego", () => {
  const [plan] = parseCityPlans({ features: [{ attributes: attributes(" Plan  A ", "X/1/20") }] }, "inForce");
  assert.deepEqual(plan, { tytul: "Plan A", uchwala: "X/1/20", status: "prawnie wiążący lub realizowany", wersjaOd: "2020-01-02",
    links: [{ label: "Uchwała", href: "https://example.org/X/1/20" }, { label: "Legenda rysunku", href: "https://example.org/a.png" }] });
  const [draft] = parseCityPlans({ features: [{ attributes: attributes("Plan B", null, { RYSUNKI: "{", OBOWIAZUJEOD: "2016-04-21" }) }] }, "draft");
  assert.match(draft.etap, /PROJEKT/);
  assert.deepEqual([draft.obowiazujeOd, draft.wersjaOd, draft.links], [undefined, "2025-11-28", []]);
  const [damaged] = parseCityPlans({ features: [{ attributes: attributes("Plan C", "X/3/20\n", { DOKUMENT_UCHWALAJACY: '{"numeridentyfikacyjny": "X/3/20\n", "lacze": "https://example.org/3"}', RYSUNKI: '[{"tytul": "obszar "Węzła"\n", "legenda": "https://example.org/3.png"}]' }) }] }, "inForce");
  assert.deepEqual([damaged.uchwala, damaged.links.map(item => item.href)], ["X/3/20", ["https://example.org/3", "https://example.org/3.png"]]);
  assert.throws(() => parseCityPlans({ error: {} }, "inForce"));
  assert.throws(() => parseCityPlans({ features: [], exceededTransferLimit: true }, "inForce"));
  assert.throws(() => buildCityPlanUrl(city.server, 13, { lng: NaN, lat: 1 }));
});

test("działka we Wrocławiu dostaje plany z udziałem z samej usługi miasta", async () => {
  const calls = [];
  const areas = await area({ calls, inForce: [feature(attributes("Plan A", "X/1/20"), square(1000, 2000, 60, 100)), feature(attributes("Plan obok", "X/2/20"), square(1100, 2000, 50))],
    draft: [feature(attributes("Plan B", null), square(1000, 2000, 100))] });
  assert.deepEqual(areas.plans.map(plan => [plan.tytul, Math.round(plan.udzial * 100), Boolean(plan.etap)]), [["Plan A", 60, false], ["Plan B", 100, true]]);
  assert.ok(areas.complete && !areas.failed);
  assert.ok(Math.abs(areas.rest - 0.4) < 0.005);
  assert.equal(calls.length, 3);
  const empty = await area();
  assert.deepEqual([empty.plans.length, empty.complete, empty.failed], [0, true, false]);
  const shown = await addParcelPlans({ plans: [], mpzp: null, incomplete: false, point: { lng: 1050, lat: 2050 } }, { geometry, parcelId, signal, retryDelay: 0, loadProjection: async () => point => point, fetchImpl: server() });
  assert.match(shown.emptyText, /na działce\.$/);
  const broken = await area({ broken: "inForce" });
  assert.deepEqual([broken.complete, broken.failed], [false, true], "awaria miasta to nie brak planu");
});

test("uchwały zmieniające i uchylające są przy planie w okienku i w raporcie", async () => {
  const document = (rola, numeridentyfikacyjny, lacze = "https://example.org/" + rola) => ({ lokalnyid: "x", rola, lacze, numeridentyfikacyjny });
  const DOKUMENTY_POZOSTALE = JSON.stringify([document("dokumentUchylajacy", "LXII/1451/18"), document("dokumentUchylajacy", "XXV/917/08"), document("dokumentUchylajacy", "X/9/99"),
    document("dokumentUniewazniajacy", "II SA/Wr 72/16", ""), document("dokumentPrzystepujacy", "I/1/20"), document("dokument", "Obw/1")]);
  const values = attributes("Plan A", "X/1/20", { DOKUMENTY_POZOSTALE });
  const [plan] = parseCityPlans({ features: [{ attributes: values }] }, "inForce");
  assert.deepEqual(plan.zmiany.map(item => [item.nazwa, item.akty.map(act => act.nr)]), [["W części uchylony przez", ["X/9/99", "XXV/917/08", "LXII/1451/18"]], ["W części unieważniony przez", ["II SA/Wr 72/16"]]]);
  assert.equal(parseCityPlans({ features: [{ attributes: values }] }, "draft")[0].zmiany, undefined);
  const areas = await area({ inForce: [feature(values, square(1000, 2000, 100))] });
  const whole = { ...mergeParcelPlans([plan], areas), rest: areas.rest };
  assert.match(parcelPlanLines(whole).join(), /realizowany · w części uchylony przez X\/9\/99, XXV\/917\/08, LXII\/1451\/18 · w części unieważniony przez II SA\/Wr 72\/16 · wersja danych od/);
  const dom = createFakeDom().document, root = dom.createElement("div");
  renderMpzp(dom, root, { plans: [plan] });
  renderMpzp(dom, root, { plans: [plan], whole });
  assert.match(root.textContent, /W części uchylony przez: X\/9\/99, XXV\/917\/08, LXII\/1451\/18.*W części unieważniony przez: II SA\/Wr 72\/16.*cała działka/);
  assert.equal(root.querySelectorAll("a").filter(link => link.href === "https://example.org/dokumentUchylajacy").length, 3);
});

test("odczyt w punkcie we Wrocławiu nie pyta usługi krajowej", async () => {
  const read = async settings => { const calls = []; return { calls, ...await loadMpzp({ lat: 51.1, lng: 17.03 }, parcelId, { signal, retryDelay: 0, includeDrawing: true, fetchImpl: server({ calls, ...settings }) }) }; };
  const found = await read({ inForce: [{ attributes: attributes("Plan A", "X/1/20") }] });
  assert.deepEqual([found.plans[0].uchwala, found.incomplete, found.drawingSource], ["X/1/20", false, city]);
  assert.equal(found.calls.filter(url => !url.startsWith(city.server) && !url.includes("/api/dzinfo")).length, 0);
  const none = await read({});
  assert.deepEqual([none.plans, none.incomplete, none.municipalEmpty], [[], false, true]);
  assert.equal((await read({ broken: "draft" })).incomplete, true);
  await assert.rejects(loadCityPlans(city, { lng: 17, lat: 51 }, async () => ({})));
});

test("rysunek Wrocławia to jeden obraz z serwera miasta, także dla dużej działki", () => {
  const url = new URL(registeredMapUrl(city, buildPlanningGetMapUrl("mpzp", [1, 2, 3, 4]), [1, 2, 3, 4]));
  assert.equal(url.origin + url.pathname, city.endpoint);
  assert.deepEqual(["bbox", "bboxSR", "size", "layers", "f"].map(key => url.searchParams.get(key)), ["1,2,3,4", "3857", "1024,1024", "show:9", "image"]);
  assert.equal(isAllowedPlanningRequest(url.href, "GET"), true);
  assert.equal(isAllowedPlanningRequest(url.href + "&x=1", "GET"), false);
  const side = 0.03, large = { type: "Polygon", coordinates: [[[17, 51], [17 + side, 51], [17 + side, 51 + side], [17, 51 + side], [17, 51]]] };
  const drawing = mpzpDrawing(large, city);
  assert.deepEqual([drawing.tiles.length, drawing.visible, drawing.width], [1, true, 1240]);
  assert.equal(isAllowedPlanningRequest(drawing.url, "GET"), true);
});
