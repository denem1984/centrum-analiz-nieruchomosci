import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { createFakeLeaflet, FakeTileLayer } from "./helpers/fake-leaflet.mjs";
import { resetDzialkiState, updateDzialkiState } from "../app/js/modules/dzialki/state.js";
import { mountPlanningLayers } from "../app/js/modules/dzialki/planning-layers.js";
import { buildMpzpInfoUrl, buildDzinfoUrl, buildEmapaCapabilitiesUrl, buildEmapaInfoUrl, buildDraftZoneInfoUrl,
  buildPlanningGetMapUrl, buildMpzpMapInfoLink, buildRuPlanInfoUrl, loadMpzp, planningRequest, safePlanningHref, parseDraftZoneInfo } from "../app/js/modules/dzialki/planning-services.js";
import { emapaTileRequest, createEmapaLayer, PROJ4_INTEGRITY } from "../app/js/modules/dzialki/planning-projection.js";
import { renderMpzp, renderAdoptedPog, renderDraftPog } from "../app/js/modules/dzialki/planning-popup.js";

const MPZP = "https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego";
const RU = "https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/ows";
const GUGIK = "https://mapy.geoportal.gov.pl/wss/ext/ProjektowanePlanyOgolneGmin";
const flush = async () => { for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

test("WMS używa pełnych URL-i, rozmiarów, CRS i osobnych stanów planu ogólnego", () => {
  const defaults = "&format=image%2Fpng&transparent=true&version=";
  const cases = [
    ["mpzp", MPZP + "?service=WMS&request=GetMap&layers=plany%2Craster%2Cwektor-str%2Cwektor-lzb%2Cwektor-pow%2Cwektor-lin%2Cwektor-pkt%2Cgranice&styles=" + defaults + "1.1.1&width=1024&height=1024&srs=EPSG%3A3857&bbox=1,2,3,4"],
    ["buildingLines", MPZP + "?service=WMS&request=GetMap&layers=wektor-lzb&styles=default" + defaults + "1.3.0&width=256&height=256&crs=EPSG%3A3857&bbox=1,2,3,4"],
    ["pogAdopted", RU + "?service=WMS&request=GetMap&layers=APP.POG.PrawnieWiazacyLubRealizowany&styles=" + defaults + "1.3.0&width=256&height=256&crs=EPSG%3A4326&bbox=1,2,3,4"],
    ["pogPending", RU + "?service=WMS&request=GetMap&layers=APP.POG.WTrakciePrzyjmowania&styles=" + defaults + "1.3.0&width=256&height=256&crs=EPSG%3A4326&bbox=1,2,3,4"],
    ["pogDraftRu", RU + "?service=WMS&request=GetMap&layers=APP.POG.WOpracowaniu&styles=" + defaults + "1.3.0&width=256&height=256&crs=EPSG%3A4326&bbox=1,2,3,4"],
    ["pogDraftGugik", GUGIK + "?service=WMS&request=GetMap&layers=strefaPlanistyczna&styles=default" + defaults + "1.3.0&width=256&height=256&crs=EPSG%3A3857&bbox=1,2,3,4"],
  ];
  for (const [id, url] of cases) assert.equal(buildPlanningGetMapUrl(id, [1, 2, 3, 4]), url);
  assert.throws(() => buildPlanningGetMapUrl("missing", [1, 2, 3, 4]));
});

test("zapytania popupów mają dokładne stare adresy i parametry", () => {
  assert.equal(buildMpzpInfoUrl({ lat: 53, lng: 17 }, "998877"), "https://analizator-nieruchomosci.onrender.com/api/mpzp-gmina-info?teryt=998877&lat=53&lon=17");
  assert.throws(() => buildMpzpInfoUrl({ lat: 53, lng: 17 }), TypeError);
  assert.equal(buildDzinfoUrl("998877_2.0001.12/3"), "https://analizator-nieruchomosci.onrender.com/api/dzinfo?id=998877_2.0001.12%2F3");
  assert.equal(buildEmapaCapabilitiesUrl("998877"), "https://wms.e-mapa.net/cgi-bin/pog/998877?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0");
  assert.equal(buildEmapaInfoUrl("998877", [500000, 600000]), "https://wms.e-mapa.net/cgi-bin/pog/998877?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=app.StrefaPlanistyczna%2Capp.AktPlanowaniaPrzestrzennego.POG&QUERY_LAYERS=app.StrefaPlanistyczna%2Capp.AktPlanowaniaPrzestrzennego.POG&STYLES=%2C&SRS=EPSG:2180&BBOX=499980,599980,500020,600020&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text%2Fxml&FEATURE_COUNT=5&FORMAT=image%2Fpng");
  assert.equal(buildDraftZoneInfoUrl({ bbox: [1, 2, 3, 4], size: { x: 1000, y: 800 }, pixel: { x: 1001, y: -1 } }), GUGIK + "?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=strefaPlanistyczna&QUERY_LAYERS=strefaPlanistyczna&STYLES=default&CRS=EPSG%3A3857&BBOX=1%2C2%2C3%2C4&WIDTH=1000&HEIGHT=800&FORMAT=image%2Fpng&INFO_FORMAT=text%2Fhtml&I=999&J=0");
  assert.throws(() => buildMpzpInfoUrl({ lat: 53, lng: 17 }, "9988772"));
});

test("GetFeatureInfo Rejestru Urbanistycznego wybiera środek w EPSG:4326 i tylko warstwy wybranego statusu", () => {
  const event = { lat: 53, lng: 17 };
  const suffix = "&STYLES=&CRS=EPSG%3A4326&BBOX=52.99995000%2C16.99995000%2C53.00005000%2C17.00005000"
    + "&WIDTH=101&HEIGHT=101&I=50&J=50&FORMAT=image%2Fpng&INFO_FORMAT=application%2Fjson&FEATURE_COUNT=8";
  const prefix = "?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=";
  const pogLayers = "APP.POG.PrawnieWiazacyLubRealizowany%2CAPP.POG.SW.PrawnieWiazacyLubRealizowany%2CAPP.POG.SJ.PrawnieWiazacyLubRealizowany"
    + "%2CAPP.POG.SZ.PrawnieWiazacyLubRealizowany%2CAPP.POG.SU.PrawnieWiazacyLubRealizowany%2CAPP.POG.SH.PrawnieWiazacyLubRealizowany"
    + "%2CAPP.POG.SP.PrawnieWiazacyLubRealizowany%2CAPP.POG.SR.PrawnieWiazacyLubRealizowany%2CAPP.POG.SI.PrawnieWiazacyLubRealizowany"
    + "%2CAPP.POG.SN.PrawnieWiazacyLubRealizowany%2CAPP.POG.SC.PrawnieWiazacyLubRealizowany%2CAPP.POG.SG.PrawnieWiazacyLubRealizowany"
    + "%2CAPP.POG.SO.PrawnieWiazacyLubRealizowany%2CAPP.POG.SK.PrawnieWiazacyLubRealizowany"
    + "%2CAPP.POG.ObszarUzupelnieniaZabudowy.PrawnieWiazacyLubRealizowany";
  for (const [id, status] of [["pogPending", "WTrakciePrzyjmowania"], ["pogDraftRu", "WOpracowaniu"]]) {
    const expected = pogLayers.replaceAll("PrawnieWiazacyLubRealizowany", status);
    assert.equal(buildRuPlanInfoUrl("pog", event, id), RU + prefix + expected + "&QUERY_LAYERS=" + expected + suffix);
  }
  const mpzpLayer = "APP.MPZP.PrawnieWiazacyLubRealizowany%2CAPP.MPZP.WTrakciePrzyjmowania%2CAPP.MPZP.WOpracowaniu";
  assert.equal(buildRuPlanInfoUrl("pog", event), RU + prefix + pogLayers + "&QUERY_LAYERS=" + pogLayers + suffix);
  assert.equal(buildRuPlanInfoUrl("mpzp", event), RU.replace("wms-pog", "wms-mpzp") + prefix + mpzpLayer + "&QUERY_LAYERS=" + mpzpLayer + suffix);
});

test("MPZP zachowuje priorytet gminy, fallback RU i równoległe szczegóły działki; błędy są niepełnością", async () => {
  const calls = [];
  const read = async (url, options) => {
    calls.push(url);
    assert.equal(options.method, "GET");
    if (url.startsWith(MPZP)) return new Response("brak wyniku dla wskazanego obszaru");
    if (url.includes("/eziudp/")) return Response.json({ data: [] });
    if (url.includes("vmpzp.igeomap.pl")) return new Response(null, { status: 404 });
    if (url.includes("mpzp-gmina")) return { ok: true, json: async () => ({ plans: [] }) };
    if (url.includes("/dzinfo")) return { ok: true, json: async () => ({ mpzp: { nazwaAktu: "Fikcyjny plan" } }) };
    assert.ok(url.startsWith(RU.replace("wms-pog", "wms-mpzp")), url);
    return Response.json({ type: "FeatureCollection", features: [{ properties: { Tytuł: "Plan RU", "Wersja obowiązuje od": "01.01.2026" } }] });
  };
  const result = await loadMpzp({ lat: 53, lng: 17 }, "998877_2.0001.12/3", { fetchImpl: read });
  assert.equal(result.plans[0].tytul, "Plan RU");
  assert.equal(result.mpzp.nazwaAktu, "Fikcyjny plan");
  assert.equal(result.incomplete, false);
  assert.equal(calls.length, 6);
  assert.ok(calls.findIndex((url) => url.includes("mpzp-gmina")) < calls.findIndex((url) => url.includes("wms-mpzp")));
  const partial = await loadMpzp({ lat: 53, lng: 17 }, null, { fetchImpl: async () => ({ ok: false, status: 503 }) });
  assert.equal(partial.incomplete, true);
  assert.deepEqual(partial.plans, []);
  const shortCalls = [];
  await loadMpzp({ lat: 53, lng: 17 }, "998877_2.0001.12/3", { fetchImpl: async (url) => {
    shortCalls.push(url);
    return { ok: true, json: async () => url.includes("gmina") ? { plans: [{ tytul: "Gminny" }] } : { mpzp: null } };
  } });
  assert.equal(shortCalls.some((url) => url.includes("rejestr-urbanistyczny")), false);
});

test("projekt planu miejscowego z Rejestru jest oznaczony i nie zastępuje brakującej odpowiedzi innego źródła", async () => {
  const act = (Tytuł, Status) => ({ properties: { Tytuł, Status, "Wersja obowiązuje od": "24.02.2026" } });
  const load = (features, { nationalDown = false } = {}) => loadMpzp({ lat: 53, lng: 17 }, "998877_2.0001.12/3", { fetchImpl: async url => {
    if (url.startsWith(MPZP)) return nationalDown ? new Response(null, { status: 503 }) : new Response("brak wyniku dla wskazanego obszaru");
    if (url.includes("/eziudp/")) return Response.json({ data: [] });
    if (url.includes("vmpzp.igeomap.pl")) return new Response(null, { status: 404 });
    if (url.includes("mpzp-gmina")) return Response.json({ exists: false, plans: [] });
    if (url.includes("/dzinfo")) return Response.json({ mpzp: null });
    return Response.json({ type: "FeatureCollection", features });
  } });
  const all = await load([act("Projekt A", "W OPRACOWANIU"), act("Plan B", "W TRAKCIE PRZYJMOWANIA"), act("Plan C", "PRAWNIE WIĄŻĄCY LUB REALIZOWANY")]);
  assert.deepEqual(all.plans.map(plan => [plan.tytul, plan.etap?.split(" – ")[0], plan.obowiazujeOd, plan.wersjaOd]), [
    ["Plan C", undefined, "24.02.2026", undefined], ["Projekt A", "PROJEKT", undefined, "24.02.2026"],
    ["Plan B", "UCHWALONY LUB W TRAKCIE PRZYJMOWANIA", undefined, "24.02.2026"]]);
  assert.equal((await load([act("Projekt A", "W OPRACOWANIU")])).incomplete, false);
  assert.equal((await load([act("Projekt A", "W OPRACOWANIU")], { nationalDown: true })).incomplete, true);
  assert.equal((await load([act("Plan C", "PRAWNIE WIĄŻĄCY LUB REALIZOWANY")], { nationalDown: true })).incomplete, false);
  assert.equal((await load(null)).incomplete, true);
  const { document } = createFakeDom(), root = document.createElement("div");
  renderMpzp(document, root, { plans: all.plans.slice(1, 2) });
  assert.match(root.textContent, /MPZP – PROJEKT – nie obowiązuje: Projekt A.*Wersja danych od: 24\.02\.2026/);
  assert.doesNotMatch(root.textContent, /Obowiązuje od/);
});

test("lokalny proj4 odpowiada blobowi oficjalnego 2.9.0, a reprojekcja odtwarza WMS gminny", async () => {
  const bytes = await readFile(new URL("../app/vendor/dzialki/proj4-2.9.0/proj4.js", import.meta.url));
  assert.equal(createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex"), "4d4a5b5cbab4242e124feb6680ad65822fcee1cb");
  assert.equal("sha256-" + createHash("sha256").update(bytes).digest("base64"), PROJ4_INTEGRITY);
  const proj4 = createRequire(import.meta.url)("../app/vendor/dzialki/proj4-2.9.0/proj4.js");
  proj4.defs("EPSG:2180", "+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
  const tile = emapaTileRequest("998877", { x: 4476, y: 2668, z: 13 }, (ll) => proj4("EPSG:4326", "EPSG:2180", ll));
  assert.equal(tile.url, "https://wms.e-mapa.net/cgi-bin/pog/998877?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=app.StrefaPlanistyczna%2Capp.StrefaPlanistyczna-etykiety&STYLES=%2C&SRS=EPSG:2180&BBOX=345609.86,571593.31,348650.86,574627.37&WIDTH=265&HEIGHT=264&FORMAT=image/png&TRANSPARENT=TRUE");
  assert.ok(tile.matrix.every(Number.isFinite));
});

function setup(t, options = {}) {
  resetDzialkiState();
  const dom = createFakeDom(), leaflet = createFakeLeaflet();
  const map = leaflet.L.map(dom.document.createElement("div"), {});
  const timers = new Map();
  let clock = 0, nextId = 0;
  const controller = mountPlanningLayers(dom.document.body, { document: dom.document,
    getBackendStatus: () => ({ state: "ready" }), subscribeBackendStatus: () => () => {},
    setTimeoutFn: (fn, delay) => { const id = ++nextId; timers.set(id, { fn, at: clock + delay }); return id; },
    clearTimeoutFn: (id) => timers.delete(id), nowFn: () => clock, ...options,
  });
  t.after(() => { controller.cleanup(); resetDzialkiState(); });
  controller.attach(map, leaflet.L);
  const input = (id) => dom.document.getElementById("dzialki-planning-" + id);
  const change = (id, value) => { input(id).checked = value; input(id).dispatch("change"); };
  const status = (id) => dom.document.querySelectorAll("[data-planning-status]").find((el) => el.dataset.planningStatus === id);
  return { ...dom, ...leaflet, map, controller, timers, input, change, status, tick: (ms) => { clock += ms; for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.fn(); } } };
}

test("panel ma sześć wyłączonych opcji i cztery informacje; monitor nie uznaje 0/0 za kompletność i sprząta", (t) => {
  const fake = setup(t);
  assert.equal(fake.document.querySelectorAll("[data-planning-layer]").length, 6);
  assert.equal(fake.map.layers.size, 0);
  assert.equal(fake.document.querySelectorAll("button.dzialki-layer-help-button").length, 4);
  fake.change("mpzp", true);
  const layer = fake.layers[0];
  assert.equal(layer.options.tileSize, 1024);
  assert.equal(fake.status("mpzp").dataset.state, "loading");
  layer._tiles.a = { current: true, el: { complete: true, naturalWidth: 1024, naturalHeight: 1024 } };
  layer.fire("tileload", { tile: layer._tiles.a.el });
  assert.equal(fake.status("mpzp").dataset.state, "complete");
  layer._tiles.b = { current: true, el: { complete: false, naturalWidth: 0, naturalHeight: 0 } };
  layer.fire("tileerror", { tile: layer._tiles.b.el });
  fake.tick(40000);
  assert.equal(fake.status("mpzp").dataset.state, "incomplete");
  fake.change("mpzp", false);
  assert.equal(fake.map.layers.size, 0);
  assert.equal(layer.listenerCount("tileerror"), 0);
  assert.equal(fake.timers.size, 0);
  fake.change("buildingLines", true);
  assert.match(fake.status("buildingLines").textContent, /dużego zbliżenia.*1:5 000.*danych wektorowych/);
});

test("pomiar blokuje popup planowania, zakończenie przywraca obsługę", t => {
  let blocked = true, opened = 0;
  const fake = setup(t, { isMapInteractionBlocked: () => blocked, hasAdditionalPopup: () => true,
    onPopupOpen: () => opened++, extendStandalonePopup: content => content,
  });
  fake.map.fire("click", { latlng: { lat: 53, lng: 17 } });
  assert.equal(opened, 0); assert.equal(fake.map.popup, undefined);
  blocked = false;
  fake.map.fire("click", { latlng: { lat: 53, lng: 17 } });
  assert.equal(opened, 1); assert.ok(fake.map.popup);
});

test("odmontowanie blokuje spóźnione odpowiedzi popupu", async (t) => {
  const releases = [];
  const fake = setup(t, { fetchImpl: async () => {
    return { ok: true, json: () => new Promise((resolve) => { releases.push(resolve); }) };
  } });
  fake.change("mpzp", true);
  const popup = fake.controller.extendPopup("Działka testowa", { latlng: { lat: 53, lng: 17 } }, { parcel: { id: "998877_2.0001.12/3" } });
  await flush();
  fake.controller.cleanup();
  for (const release of releases) release({ plans: [], mpzp: null });
  await flush();
  assert.doesNotMatch(popup.textContent, /Wczytano\./);
  assert.match(popup.textContent, /Anulowano/);
});

test("popup odróżnia poprawny brak danych od niepełnego sprawdzenia źródeł", async (t) => {
  let fail = false;
  const fake = setup(t, { loadProjection: async () => () => [660000, 486500],
    fetchImpl: async (url) => fail ? { ok: false, status: 503 }
    : url.includes("vmpzp.igeomap.pl") ? new Response(null, { status: 404 })
    : { ok: true, text: async () => "brak wyniku dla wskazanego obszaru", json: async () => url.includes("gmina") ? { exists: false, plans: [] } : url.includes("/dzinfo") ? { mpzp: null }
      : url.includes("wms-mpzp") ? { type: "FeatureCollection", features: [] } : { found: false, plany: [] } } });
  fake.change("mpzp", true);
  const event = { latlng: { lat: 53, lng: 17 } }, selection = { parcel: { id: "998877_2.0001.12/3" } };
  const empty = fake.controller.extendPopup("Działka testowa", event, selection);
  await flush();
  assert.equal(empty.querySelector("section").dataset.state, "empty");
  assert.match(empty.textContent, /Źródła nie podały planu miejscowego w tym punkcie, ale może go pokazywać rysunek na mapie\./);
  assert.doesNotMatch(empty.textContent, /Gminny WMS/, "brak planu jest opisany jednym zdaniem");
  assert.equal(empty.querySelector("a").href, buildMpzpMapInfoLink([660000, 486500]));
  fail = true;
  const partial = fake.controller.extendPopup("Działka testowa", event, selection);
  await flush();
  assert.equal(partial.querySelector("section").dataset.state, "incomplete");
  assert.match(partial.textContent, /Wynik jest niepełny/);
  assert.equal(partial.querySelector("a").href, buildMpzpMapInfoLink([660000, 486500]));
});

test("popup Olsztyna odczytuje uchwaloną strefę z RU i uzupełnia pusty wynik MPZP, zachowując obsługę błędów", async (t) => {
  const calls = [];
  let mpzp = [{ properties: { Tytuł: "Przykładowy MPZP", Status: "Prawnie wiążący", "Wersja obowiązuje od": "01.01.2020" } }];
  const fake = setup(t, { fetchImpl: async (url) => {
    calls.push(url);
    if (url.includes("vmpzp.igeomap.pl")) return new Response(null, { status: 404 });
    const data = url.includes("wms-pog") ? { type: "FeatureCollection", features: [
      { properties: { Tytuł: "Przykładowy POG", "Wersja obowiązuje od": "03.07.2026", "Link do Rejestru Urbanistycznego": "https://example.org/plan" } },
      { properties: { Oznaczenie: "18SU", Nazwa: "Strefa usługowa", "Maksymalna wysokość zabudowy": "12 m" } },
    ] } : url.includes("wms-mpzp") ? { type: "FeatureCollection", features: mpzp }
      : url.includes("mpzp-gmina") ? { exists: false, plans: [] } : url.includes("/dzinfo") ? { mpzp: null } : { found: false, plany: [] };
    return { ok: true, text: async () => "brak wyniku dla wskazanego obszaru", json: async () => data };
  } });
  fake.change("mpzp", true);
  fake.change("pogAdopted", true);
  const event = { latlng: { lat: 53, lng: 17 } }, selection = { parcel: { id: "286201_1.0001.1" } };
  const open = () => fake.controller.extendPopup("Działka testowa", event, selection);
  let popup = open();
  await flush();
  assert.deepEqual(popup.querySelectorAll("section").map(x => x.dataset.state), ["ready", "ready"]);
  assert.match(popup.textContent, /Przykładowy MPZP.*01\.01\.2020/);
  assert.match(popup.textContent, /18SU.*12 m.*Przykładowy POG.*03\.07\.2026/);
  assert.equal(popup.querySelector("a").href, "https://example.org/plan");
  assert.equal(calls.some(url => url.includes("wms.e-mapa.net")), false);
  mpzp = [];
  popup = open();
  await flush();
  assert.equal(popup.querySelector("section").dataset.state, "empty");
  mpzp = null;
  popup = open();
  await flush();
  assert.equal(popup.querySelector("section").dataset.state, "incomplete");
});

test("statusy planu ogólnego bez danych zbiera jedno zdanie, a awaria źródła zostaje osobno", async (t) => {
  let working = true;
  const fake = setup(t, { fetchImpl: async (url) => {
    if (!working) return { ok: false, status: 503 };
    if (url.includes("wms.e-mapa.net")) return new Response(null, { status: 404 });
    const features = url.includes("WOpracowaniu") ? [{ properties: { Tytuł: "Projekt POG" } }, { properties: { Oznaczenie: "18SU", Nazwa: "Strefa usługowa" } }] : [];
    return { ok: true, text: async () => "brak wyniku dla wskazanego obszaru",
      json: async () => url.includes("wms-pog") ? { type: "FeatureCollection", features } : { data: [] } };
  } });
  for (const id of ["pogAdopted", "pogPending", "pogDraftRu"]) fake.change(id, true);
  const event = { latlng: { lat: 53, lng: 17 } }, selection = { parcel: { id: "998877_2.0001.12/3" } };
  const open = async () => { const popup = fake.controller.extendPopup("Działka testowa", event, selection); await flush(); await flush(); return popup; };
  const shown = popup => popup.querySelectorAll("section").filter(section => !section.hidden).map(section => section.children[0].textContent);
  const popup = await open(), note = popup.querySelector("p.dzialki-planning-empty");
  assert.deepEqual(shown(popup), ["Plan ogólny gminy – projektowany (Rejestr Urbanistyczny)"]);
  assert.equal(note.textContent, "Źródła nie podały planu ogólnego w statusie: obowiązujący, w trakcie przyjmowania.");
  working = false;
  const failed = await open();
  assert.equal(shown(failed).length, 3, "nieudany odczyt nie jest brakiem danych");
  assert.equal(failed.querySelector("p.dzialki-planning-empty").textContent, "");
});

// Gmina na wspólnej platformie, która zwraca błąd zamiast planu. „hold” wstrzymuje usługę krajową.
function brokenPlatform({ hold, zone, register = true } = {}) {
  const calls = [], names = { "wss/ext/Krajowa": "krajowa", "mpzp-map": "gmina", "wms-mpzp": "rejestr", eziudp: "spis" };
  const error = "<ServerException>Layer(s) not valid</ServerException>";
  const features = register ? [{ properties: { Tytuł: "Plan fikcyjny", Status: "Prawnie wiążący", "Wersja obowiązuje od": "01.01.2020", "Link do Rejestru Urbanistycznego": "https://example.org/ru" } }] : [];
  const fetchImpl = async url => {
    const name = Object.entries(names).find(([part]) => url.includes(part))?.[1];
    if (name) calls.push(name);
    if (name === "krajowa") { await hold; return new Response(zone ?? error); }
    if (name === "gmina") return new Response(error);
    if (name === "rejestr") return Response.json({ type: "FeatureCollection", features });
    if (name === "spis") return Response.json({ data: [{ teryt: "998877_2", zbior: "MPZP", uslugi: { przegladania: ["https://mapa.inspire-hub.pl/fikcyjna"] } }] });
    return Response.json(url.includes("/dzinfo") ? { mpzp: null } : { exists: false, plans: [] });
  };
  return { calls, fetchImpl };
}
const PLACE = { lat: 53, lng: 17 }, PARCEL = "998877_2.0001.12/3";

test("plan z Rejestru jest w okienku, zanim odpowie milcząca usługa, a pełny wynik zastępuje podgląd", async (t) => {
  for (const [zone, expected] of [[undefined, /Plan fikcyjny/], ["<table><tr><th>SYMBOL_TER</th><th>OPIS_PRZEZ</th></tr><tr><td>U</td><td>usługi</td></tr></table>", /Oznaczenie w punkcie: U – usługi/]]) {
    let release;
    const { calls, fetchImpl } = brokenPlatform({ zone, hold: new Promise(resolve => { release = resolve; }) });
    const fake = setup(t, { fetchImpl });
    fake.change("mpzp", true);
    const popup = fake.controller.extendPopup("Działka testowa", { latlng: PLACE }, { parcel: { id: PARCEL } }), section = popup.querySelector("section");
    await flush();
    assert.doesNotMatch(popup.textContent, /Plan fikcyjny/, "szybka odpowiedź usług nie potrzebuje podglądu");
    await new Promise(resolve => setTimeout(resolve, 560));
    await flush();
    assert.equal(section.dataset.state, "loading");
    assert.match(popup.textContent, /Sprawdzam oznaczenie terenu….*MPZP: Plan fikcyjny.*Obowiązuje od: 01\.01\.2020.*Rejestr Urbanistyczny/);
    release();
    await flush(); await flush();
    assert.equal(section.dataset.state, "ready");
    assert.match(popup.textContent, expected);
    assert.doesNotMatch(popup.textContent, /Sprawdzam oznaczenie/);
    assert.ok(popup.textContent.split("Plan fikcyjny").length <= 2, "plan nie jest wypisany dwa razy");
    assert.equal(calls.filter(name => name === "rejestr").length, 1, "podgląd i wynik korzystają z jednej odpowiedzi");
    fake.controller.cleanup();
  }
});

test("rysunek rusza zaraz po pytaniu o plan, chyba że oznaczenie jest znane z tekstu", async (t) => {
  const geometry = { type: "Polygon", coordinates: [[[17, 53], [17.001, 53], [17.001, 53.001], [17, 53.001], [17, 53]]] };
  const terrain = "<table><tr><th >fid</th><th >SYMBOL_TER</th><th >OPIS_PRZEZ</th></tr><tr><td>1</td><td>14RN</td><td>RN - teren rolny</td></tr></table>";
  let zone = "", national = "brak wyniku dla wskazanego obszaru", calls = [], aborted = 0, run = 0;
  const fake = setup(t, { fetchImpl: async (url, { signal } = {}) => {
    if (url.startsWith(MPZP) && url.includes("GetMap")) {
      const own = run;
      calls.push("rysunek");
      signal.addEventListener("abort", () => { if (own === run) aborted += 1; });
      return new Response(null, { status: 503 });
    }
    if (url.startsWith(MPZP)) { calls.push("krajowa"); return new Response(national); }
    if (url.includes("mpzp-gmina")) { calls.push("gmina"); return Response.json({ exists: true, plans: zone === null ? [] : [{ tytul: "Plan A", zone }] }); }
    if (url.includes("/dzinfo")) return Response.json({ mpzp: null });
    if (url.includes("/eziudp/")) { calls.push("spis"); return Response.json({ data: [] }); }
    if (url.includes("rejestr-urbanistyczny")) return Response.json({ type: "FeatureCollection", features: [] });
    return new Response(null, { status: 404 });
  } });
  updateDzialkiState({ planningLayers: { mpzp: true } });
  const click = async parcel => {
    calls = []; aborted = 0; run += 1;
    const popup = fake.controller.extendPopup("Działka testowa", { latlng: PLACE }, { parcel: { id: parcel }, geometry });
    for (let i = 0; i < 100 && popup.querySelector("section").dataset.state === "loading"; i++) await new Promise(resolve => setTimeout(resolve, 10));
    return [calls, aborted, Boolean(popup.querySelector("details.dzialki-mpzp-drawing"))];
  };
  const early = ["gmina", "krajowa", "rysunek", "rysunek"];
  assert.deepEqual(await click("998877_2.0001.12/3"), [[...early, "spis"], 0, true], "rysunek nie czeka na koniec odczytu i nie jest powtarzany");
  zone = "3MN";
  assert.deepEqual(await click("998877_2.0001.12/4"), [["gmina"], 0, false]);
  zone = null;
  const [order, stopped] = await click("998875_2.0001.12/3");
  assert.deepEqual([order.slice(0, 7), stopped], [[...early, "spis", "gmina", "krajowa"], 2], "drugi punkt działki przerywa rysunek, żeby nie czekać za nim w kolejce");
  zone = ""; national = terrain;
  assert.deepEqual(await click("998876_2.0001.12/3"), [early, 2, false], "niepotrzebny rysunek jest przerywany");
  assert.deepEqual(await click("998876_2.0001.12/4"), [["gmina", "krajowa"], 0, false], "druga działka tej gminy już o niego nie pyta");
});

test("gmina, która zwróciła błąd, nie jest zaraz pytana ponownie, chyba że na wyraźne życzenie", async () => {
  const { calls, fetchImpl } = brokenPlatform();
  const read = options => loadMpzp(PLACE, PARCEL, { fetchImpl, includeDrawing: true, ...options });
  const first = await read();
  assert.deepEqual([calls.splice(0), first.plans.length, first.incomplete, first.drawingSource?.layers, first.serviceRefused], [["krajowa", "spis", "gmina", "rejestr"], 1, false, ["mpzp"], true]);
  const second = await read();
  assert.deepEqual([calls.splice(0), second.plans, second.incomplete, second.drawingSource, second.serviceRefused], [["rejestr"], first.plans, false, first.drawingSource, true]);
  const third = await read({ fetchImpl: url => fetchImpl(url), refusalsOf: fetchImpl, pointOnly: true });
  assert.deepEqual([calls.splice(0), third.incomplete], [[], true], "kolejne punkty działki też o tym wiedzą");
  await read({ fresh: true });
  assert.deepEqual(calls.splice(0), ["krajowa", "spis", "gmina", "rejestr"]);
  const empty = brokenPlatform({ register: false });
  for (let i = 0; i < 2; i++) assert.equal((await loadMpzp(PLACE, PARCEL, { fetchImpl: empty.fetchImpl })).incomplete, true, "brak odpowiedzi gminy to nie brak planu");
});

test("sama awaria serwera gminy nie wyłącza usługi krajowej", async () => {
  const { calls, fetchImpl } = brokenPlatform({ zone: "brak wyniku dla wskazanego obszaru" });
  for (let i = 0; i < 2; i++) {
    assert.equal((await loadMpzp(PLACE, PARCEL, { fetchImpl })).serviceRefused, undefined);
    assert.ok(calls.splice(0).includes("krajowa"));
  }
});

test("link do źródła rysunku kieruje do wskazanego punktu, w metrach EPSG:2180", () => {
  const layers = "granice%2Craster%2Cwektor-str%2Cwektor-lzb%2Cwektor-lin%2Cwektor-pow%2Cwektor-pkt";
  assert.equal(buildMpzpMapInfoLink([660000, 486500]), MPZP + "?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS="
    + layers + "&QUERY_LAYERS=" + layers + "&SRS=EPSG%3A2180&BBOX=659950.00%2C486450.00%2C660050.00%2C486550.00"
    + "&WIDTH=101&HEIGHT=101&X=50&Y=50&FORMAT=image%2Fpng&INFO_FORMAT=text%2Fhtml&TRANSPARENT=TRUE");
  assert.throws(() => buildMpzpMapInfoLink([NaN, 0]));
});

test("zimny backend pokazuje sekundy i nie otrzymuje żądań planu przed gotowością", async (t) => {
  let release, subscriber;
  const calls = [];
  const fake = setup(t, {
    getBackendStatus: () => ({ state: "waking" }),
    subscribeBackendStatus: (_id, listener) => { subscriber = listener; return () => {}; },
    checkBackend: () => new Promise((resolve) => { release = resolve; }),
    fetchImpl: async (url) => { calls.push(url); return { ok: true, json: async () => url.includes("gmina") ? { plans: [{ tytul: "Plan fikcyjny" }] } : { mpzp: null } }; },
  });
  fake.change("mpzp", true);
  const popup = fake.controller.extendPopup("Działka testowa", { latlng: { lat: 53, lng: 17 } }, { parcel: { id: "998877_2.0001.12/3" } });
  await flush();
  subscriber({ state: "waking", waitSeconds: 17 });
  assert.match(popup.textContent, /oczekiwanie: 17 s/);
  assert.equal(calls.length, 0);
  release({ state: "ready" });
  await flush();
  assert.equal(calls.length, 2);
  assert.equal(popup.querySelector("section").dataset.state, "ready");
});

test("kafelek gminnego POG jawnie zgłasza timeout, ponawia ten sam URL i anuluje pracę po usunięciu", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  class Grid extends FakeTileLayer { constructor(options) { super("", options); } }
  Grid.extend = (methods) => { class Layer extends Grid {} Object.assign(Layer.prototype, methods); return Layer; };
  const images = [], requests = [], outcomes = [];
  class ImageClass {
    constructor() { images.push(this); this.naturalWidth = this.naturalHeight = 256; }
    set src(value) { requests.push(value); }
    removeAttribute() {}
  }
  const { document } = createFakeDom();
  const layer = createEmapaLayer({ GridLayer: Grid }, { project: ([x,y]) => [x * 1000, y * 1000], teryt: "998877", documentRef: document, ImageClass });
  const tile = layer.createTile({x:4476,y:2668,z:13}, (error) => outcomes.push(error));
  tile.getContext = () => ({ setTransform() {}, drawImage() {} });
  t.mock.timers.tick(20000);
  assert.equal(tile.dataset.tileState, "error");
  assert.equal(tile.complete, false);
  assert.equal(outcomes.length, 1);
  tile.retryPlanningTile();
  assert.equal(requests.length, 2);
  assert.equal(requests[0], requests[1]);
  images[0].onload();
  assert.equal(tile.complete, true);
  assert.equal(outcomes[1], null);
  const cancelled = layer.createTile({x:4476,y:2669,z:13}, () => outcomes.push("unexpected"));
  layer.fire("tileunload", { tile: cancelled });
  t.mock.timers.tick(20000);
  assert.equal(cancelled.dataset.tileState, "cancelled");
  assert.equal(outcomes.length, 2);
});

test("renderer nie montuje HTML i przepuszcza tylko bezpieczne linki HTTPS; zachowuje pola stref", () => {
  const { document } = createFakeDom();
  const root = document.createElement("div");
  assert.equal(renderMpzp(document, root, { plans: [{ tytul: "<script>fikcyjne</script>", links: [{ href: "javascript:alert(1)" }, { label: "Uchwała", href: "https://example.org/plan" }] }], mpzp: { strefy: [{ etykieta: "MN", opis: "Testowa" }] } }), true);
  assert.equal(root.querySelectorAll("script").length, 0);
  assert.equal(root.querySelectorAll("a").length, 1);
  assert.match(root.textContent, /<script>fikcyjne<\/script>/);
  assert.match(root.textContent, /MN – Testowa/);
  assert.equal(safePlanningHref("https://user:password@example.org/"), null);
  assert.equal(renderAdoptedPog(document, root, { zones: [{ oznaczenie: "SJ", profilPodstawowy: "Testowy", maksWysokoscZabudowy: "12" }], plan: { tytul: "Plan", obowiazujeOd: "2026-01-01" } }), true);
  assert.match(root.textContent, /Maks\. wysokość zabudowy: 12/);
  assert.equal(renderDraftPog(document, root, [{ Oznaczenie: "SU", "Profil dodatkowy": "Test" }]), true);
  assert.match(root.textContent, /Projektowany POG – strefa: SU/);
  assert.equal(renderMpzp(document, root, { plans: [], mpzp: null }), false);
});

test("parser HTML usuwa zasoby przed parsowaniem i odrzuca wyjątek WMS", () => {
  let parsed;
  class Parser { parseFromString(source) { parsed = source; return { querySelectorAll: () => [] }; } }
  assert.deepEqual(parseDraftZoneInfo('<img src="https://example.org/x"><script>bad()</script><p>bez danych</p>', Parser), []);
  assert.doesNotMatch(parsed, /img|script|https/);
  assert.throws(() => parseDraftZoneInfo("<ServiceException>error</ServiceException>", Parser));
});

test("zapytanie jest ponawiane raz, bez odmów i anulowanych, a po drugiej awarii serwer dostaje przerwę", async () => {
  const url = "https://example.org/usluga";
  const server = (...answers) => {
    const fetchImpl = async () => { fetchImpl.calls += 1; const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; };
    fetchImpl.calls = 0;
    return fetchImpl;
  };
  const down = () => new Response(null, { status: 503 });
  for (const failure of [down(), new TypeError("zerwane połączenie"), new Response("PNG")]) {
    const fetchImpl = server(failure, Response.json({ ok: true }));
    assert.deepEqual(await planningRequest(url, { fetchImpl, retryDelay: 0 }), { ok: true });
    assert.equal(fetchImpl.calls, 2);
  }
  for (const status of [403, 404, 429]) {
    const refused = server(new Response(null, { status }));
    await assert.rejects(planningRequest(url, { fetchImpl: refused, retryDelay: 0 }));
    assert.equal(refused.calls, 1, "odmowa " + status);
  }
  const silent = async (_url, { signal }) => { silent.calls += 1; return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))); };
  silent.calls = 0;
  const keepAlive = setTimeout(() => {}, 5000);
  await assert.rejects(planningRequest(url, { fetchImpl: silent, retryDelay: 0, timeout: 20, signal: new AbortController().signal }), { name: "TimeoutError" });
  clearTimeout(keepAlive);
  assert.equal(silent.calls, 1, "milczący serwer nie dostaje drugiego zapytania");
  const single = server(down());
  await assert.rejects(planningRequest(url, { fetchImpl: single }));
  assert.equal(single.calls, 1, "bez zgody wywołującego nie ma ponowienia");
  const broken = server(down(), down(), down(), down());
  await assert.rejects(planningRequest(url, { fetchImpl: broken, retryDelay: 0 }));
  await assert.rejects(planningRequest(url, { fetchImpl: broken, retryDelay: 0 }));
  assert.equal(broken.calls, 3);
  const controller = new AbortController();
  const cancelled = server(down(), down());
  const pending = planningRequest(url, { fetchImpl: cancelled, retryDelay: 20, signal: controller.signal });
  controller.abort();
  await assert.rejects(pending);
  assert.equal(cancelled.calls, 1);
});
