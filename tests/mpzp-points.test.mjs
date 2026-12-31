import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { combinePoints, loadParcelPoints, spreadPoints } from "../app/js/modules/dzialki/mpzp-points.js";
import { addParcelPlans, mergeParcelPlans, parcelPlanLines } from "../app/js/modules/dzialki/mpzp-parcel.js";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { parcelContainsPoint } from "../app/js/modules/dzialki/egib.js";
import { collectReportParcel } from "../app/js/modules/dzialki/report-data.js";

const rectangle = (width, height) => ({ type: "Polygon", coordinates: [[[19, 53], [19 + width, 53], [19 + width, 53 + height], [19, 53 + height], [19, 53]]] });
const large = rectangle(0.02, 0.01), small = rectangle(0.001, 0.0005);
const middle = geometry => ({ lng: geometry.coordinates[0][2][0] / 2 + 9.5, lat: geometry.coordinates[0][2][1] / 2 + 26.5 });
const signal = new AbortController().signal, id = "998877_2.0001.1";
const none = { plans: [], complete: false, failed: false };
// Usługa Działki podaje plan zależnie od punktu.
const server = (plansAt, calls = []) => async url => {
  calls.push(String(url));
  if (!String(url).includes("mpzp-gmina")) return new Response(null, { status: 404 });
  const query = new URL(url).searchParams, plans = plansAt({ lng: Number(query.get("lon")), lat: Number(query.get("lat")) }, calls.length);
  return plans ? Response.json({ exists: true, plans }) : new Response(null, { status: 429 });
};
const load = (fetchImpl, more = {}) => loadParcelPoints({ geometry: large, point: middle(large), parcelId: id, plans: [], areas: none, signal, fetchImpl, ...more });

test("dodatkowe punkty leżą w działce i dzielą ją na części, także przy wąskiej i dwuczęściowej działce", () => {
  const spread = spreadPoints(large, middle(large));
  assert.equal(spread.length, 4);
  for (const east of [true, false]) for (const north of [true, false]) {
    assert.ok(spread.some(point => point.lng > 19.01 === east && point.lat > 53.005 === north), "punkt w każdej ćwiartce");
  }
  const strip = { type: "Polygon", coordinates: [[[19, 53], [19.0001, 53], [19.02, 53.01], [19.0199, 53.01], [19, 53]]] };
  const parts = { type: "MultiPolygon", coordinates: [rectangle(0.004, 0.004).coordinates, [[[19.02, 53], [19.024, 53], [19.024, 53.004], [19.02, 53.004], [19.02, 53]]]] };
  for (const geometry of [strip, parts]) {
    const points = spreadPoints(geometry, { lng: 19.002, lat: 53.002 });
    assert.equal(new Set(points.map(point => JSON.stringify(point))).size, 4);
    assert.ok(points.every(point => parcelContainsPoint(geometry, point)));
  }
  assert.ok(spreadPoints(parts, { lng: 19.002, lat: 53.002 }).some(point => point.lng > 19.01), "druga część też ma punkt");
});

// Wygięta droga szerokości ok. 6 m: ok. 200 m na wschód i ok. 220 m na północ.
const road = { type: "Polygon", coordinates: [[[19, 53], [19.003, 53], [19.003, 53.002], [19.00291, 53.002], [19.00291, 53.000054], [19, 53.000054], [19, 53]]] };

test("na wąskiej drodze punkty leżą w połowie jej szerokości i na obu ramionach", () => {
  const points = spreadPoints(road, { lng: 19.0001, lat: 53.00002 });
  assert.equal(points.length, 4);
  assert.ok(points.some(point => point.lng < 19.0028) && points.some(point => point.lat > 53.001), "oba ramiona drogi");
  for (const { lng, lat } of points) {
    const metres = lat > 53.0001 ? Math.min(lng - 19.00291, 19.003 - lng) * 66900 : Math.min(lat - 53, 53.000054 - lat) * 111195;
    assert.ok(metres > 2, "daleko od granicy działki: " + metres);
  }
});

test("długa działka poniżej 1 ha też ma pięć punktów, a krótka nie", async () => {
  const start = { lng: 19.0001, lat: 53.00002 }, calls = [];
  const east = point => point.lat > 53.001 ? [{ tytul: "Plan północny" }] : [];
  const found = await load(server(east, calls), { geometry: road, point: start });
  assert.deepEqual([found.count, found.full, found.plans.map(plan => plan.tytul), calls.length], [5, true, ["Plan północny"], 4]);
  const plot = rectangle(0.0014, 0.0008);
  assert.equal(await load(server(east, calls), { geometry: plot, point: middle(plot) }), null);
  assert.equal(calls.length, 4, "działka ok. 90 × 90 m bez dodatkowych pytań");
});

test("dodatkowe punkty są tylko dla dużej działki bez granic planów i czytane raz", async () => {
  const calls = [], fetchImpl = server(() => [], calls);
  for (const more of [{ geometry: small, point: middle(small) }, { areas: { ...none, complete: true } }, { areas: { ...none, failed: true } }, { detailsFailed: true },
    { areas: { ...none, plans: [{ tytul: "Plan z Rejestru", udzial: 1 }] } }, { areas: null }]) assert.equal(await load(fetchImpl, more), null);
  assert.equal(calls.length, 0);
  assert.deepEqual(await load(fetchImpl), { plans: [], count: 5, full: true });
  assert.equal(calls.length, 4, "gmina odpowiedziała, więc inne źródła nie są pytane");
  await load(fetchImpl);
  assert.equal(calls.length, 4);
  for (let i = 2; i <= 10; i++) assert.equal((await load(fetchImpl, { parcelId: "998877_2.0001." + i })).count, 5);
  assert.equal(await load(fetchImpl, { parcelId: "998877_2.0001.11" }), null, "limit zapytań");
  assert.equal(calls.length, 40);
});

test("po nieudanym odczycie granic dodatkowe punkty pytają też Rejestr", async () => {
  const calls = [], base = server(() => [], calls);
  const feature = { properties: { "Tytuł": "Plan z Rejestru", Status: "Prawnie wiążący lub realizowany" } };
  const fetchImpl = async url => String(url).includes("wms-mpzp") ? (calls.push(String(url)), Response.json({ type: "FeatureCollection", features: [feature] })) : base(url);
  const areas = { ...none, failed: true, onlyRegister: true };
  const found = await load(fetchImpl, { areas });
  assert.deepEqual([found.full, found.plans.map(plan => [plan.tytul, plan.punkty, plan.punktow])], [true, [["Plan z Rejestru", 4, 5]]]);
  assert.equal(calls.length, 8);
  // Rejestr też nie odpowiada, więc nie wolno uznać punktów za sprawdzone.
  assert.equal(await load(server(() => []), { areas }), null);
});

test("odmowa serwera przerywa sprawdzanie i liczą się tylko odczytane punkty", async () => {
  const calls = [], found = await load(server((point, number) => number < 3 ? [] : null, calls));
  assert.deepEqual([found.count, calls.length], [3, 3]);
  assert.equal(await load(server(() => null)), null);
  await assert.rejects(load(server(() => []), { signal: AbortSignal.abort() }));
});

test("plan w kilku punktach daje jeden wpis z liczbą punktów i oznaczeniami", () => {
  const a = { tytul: "Plan A", uchwala: "I/1/2020", zone: "1MN" }, b = { tytul: "Plan B", uchwala: "I/2/2020", zone: "2ZP" };
  const plans = combinePoints([a], [[a], [{ ...a, zone: "3U" }], [b], []]);
  assert.deepEqual(plans.map(plan => [plan.tytul, plan.punkty, plan.punktow, plan.zone, plan.inneStrefy]), [["Plan A", 3, 5, "1MN", ["3U"]], ["Plan B", 1, 5, "", ["2ZP"]]]);
  assert.equal(a.punkty, undefined, "dane źródła zostają bez zmian");
  assert.equal(combinePoints([], [[{ tytul: "Miejscowy plan zagospodarowania przestrzennego" }], [{ tytul: "Miejscowy plan zagospodarowania przestrzennego" }]]).length, 1);
  const merged = mergeParcelPlans(plans, { plans: [{ tytul: "Plan A", uchwala: "I/1/2020", udzial: 0.6, atPoint: true }] });
  assert.deepEqual(parcelPlanLines({ ...merged, rest: 0 }), ["Plan A · uchwała I/1/2020 · ok. 60% działki · W punkcie: 1MN · w innej części działki: 3U",
    "Plan B · uchwała I/2/2020 · wskazany w 1 z 5 sprawdzonych punktów działki · w innej części działki: 2ZP"]);
});

test("okienko dopisuje plan z innej części działki albo mówi, ile punktów sprawdzono", async () => {
  const loadProjection = async () => ([x, y]) => [x * 60000, y * 110000];
  const add = (plans, plansAt) => addParcelPlans({ point: middle(large), plans }, { geometry: large, parcelId: id, signal, retryDelay: 0, loadProjection, readPoints: loadParcelPoints,
    fetchImpl: async url => String(url).includes("/eziudp/") ? Response.json({ data: [] }) : String(url).includes("app-mpzp/wfs") ? new Response('<wfs:FeatureCollection numberMatched="0" numberReturned="0"/>') : server(plansAt)(url) });
  const east = point => point.lng > 19.01 ? [{ tytul: "Plan wschodni", zone: "5P", links: [{ label: "Uchwała", href: "https://example.org/u" }] }] : [];
  const found = await add([], east), { document } = createFakeDom(), root = document.createElement("div");
  assert.equal(renderMpzp(document, root, found), true);
  assert.match(root.textContent, /MPZP: Plan wschodni.*Wskazany w 2 z 5 sprawdzonych punktów działki.*Oznaczenie w innej części działki: 5P/);
  const second = document.createElement("div"), known = [{ tytul: "Plan główny", zone: "1R" }];
  renderMpzp(document, second, { plans: known });
  renderMpzp(document, second, await add(known, east));
  assert.match(second.textContent, /Oznaczenie w punkcie: 1R.*MPZP: Plan główny.*Wskazany w 1 z 5.*MPZP: Plan wschodni/);
  assert.equal(second.querySelectorAll("a").length, 1);
  assert.match((await add([], () => [])).emptyText, /w 5 sprawdzonych punktach działki/);
});

test("raport dużej działki bez granic planów podaje liczbę sprawdzonych punktów", async () => {
  const empty = { zones: [], plan: null };
  const report = async plansAt => Object.fromEntries((await collectReportParcel({ selection: { parcel: { id }, geometry: large, egib: { area: "148 ha" } }, signal,
    loadProjection: async () => ([x, y]) => [x * 60000, y * 110000], readPog: async () => ({ adopted: empty, pending: empty, draft: empty, incomplete: false }),
    fetchImpl: async url => {
      url = String(url);
      if (url.includes("/eziudp/")) return Response.json({ data: [] });
      if (url.includes("KrajowaIntegracja")) return new Response("brak wyniku dla wskazanego obszaru");
      if (url.includes("app-mpzp/wfs")) return new Response('<wfs:FeatureCollection numberMatched="0" numberReturned="0"/>');
      if (url.includes("wms-mpzp")) return Response.json({ type: "FeatureCollection", features: [] });
      if (url.includes("/dzinfo")) return Response.json({ mpzp: null });
      return server(plansAt)(url);
    } })).fields)["Zagospodarowanie (MPZP)"];
  assert.equal(await report(() => []), "Sprawdzone źródła nie wskazały planu miejscowego w 5 punktach działki");
  assert.equal(await report(point => point.lng > 19.011 ? [{ tytul: "Plan wschodni", uchwala: "I/2/2020" }] : []), "Plan wschodni · I/2/2020 · wskazany w 2 z 5 sprawdzonych punktów działki");
});
