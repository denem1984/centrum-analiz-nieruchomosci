import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPlanZones, inPlanGroup, needsPlanZone, parcelPoints, PLAN_GROUPS, planGroupOf, zoneLabel } from "../app/js/modules/rcn/plan-zone.js";
import { offersTarget } from "../app/js/modules/rcn/offers-gap.js";
import { rcnTransactionHeaders, rcnTransactionRows, selectRcnRates } from "../app/js/modules/rcn/rates.js";
import { reportTextEditor } from "../app/js/modules/rcn/report-word-text.js";

const square = (x, y, size = 0.001) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]];
const parcel = (id, x) => ({ local_id: id, parcel_count: 1, geometry: { type: "Polygon", coordinates: square(x, 50) } });
const PLAN = "PL.ZIPPZP.10_990101-POG_1POG_20260916T202050";
const plan = { properties: { "Tytuł": "PLAN OGÓLNY GMINY TESTOWO", Identyfikator: PLAN } };
const zone = name => ({ properties: { Oznaczenie: name, Nazwa: "STREFA" } });
const act = effective => `<wfs:FeatureCollection numberMatched="1" numberReturned="1"><app-pog:DokumentFormalny><app-pog:uchwala/>
  <app-pog:tytul>Uchwała nr I/1/26</app-pog:tytul><app-pog:dataWejsciaWZycie>${effective}</app-pog:dataWejsciaWZycie></app-pog:DokumentFormalny></wfs:FeatureCollection>`;

// Odpowiedź zależy od długości geograficznej punktu, czyli od działki.
function service(answer, effective = "2026-09-16") {
  const points = [], acts = [];
  const fetchImpl = async url => {
    const params = new URL(url).searchParams;
    if (/wfs/i.test(params.get("service") ?? "")) { acts.push(url); return new Response(act(effective)); }
    const [south, west, north, east] = params.get("BBOX").split(",").map(Number);
    points.push([(south + north) / 2, (west + east) / 2]);
    return Response.json({ type: "FeatureCollection", features: answer((west + east) / 2) });
  };
  return { points, acts, load: createPlanZones({ fetchImpl, today: "2026-12-23" }) };
}

test("strefa jest potrzebna tylko bez użytecznego wpisu w rejestrze", () => {
  for (const use of ["", undefined, "innyNiewymieniony", "brakMPZPLubWZ"]) assert.equal(needsPlanZone({ plan_use: use }), true);
  for (const use of ["las", "innyNiewymieniony;las", "decyzjaWarunkiZabudowy"]) assert.equal(needsPlanZone({ plan_use: use }), false);
  assert.equal(zoneLabel("SJ;SO"), "zabudowa jednorodzinna (SJ), otwarta (SO)");
  assert.equal(zoneLabel(""), "");
});

test("każda działka z aktu dostaje własny punkt, a niepełne obrysy nie dają strefy", async () => {
  const both = { local_id: "990101_1.0001.1, 990101_1.0001.2", parcel_count: 2, geometry: { type: "MultiPolygon", coordinates: [square(17, 50), square(18, 50)] } };
  const { points, acts, load } = service(x => [plan, zone(x < 17.5 ? "12SJ" : "3SO")]);
  assert.equal(await load(both), "SJ;SO");
  assert.deepEqual(points.map(point => point.map(value => value.toFixed(4))), [["50.0005", "17.0005"], ["50.0005", "18.0005"]]);
  assert.equal(await load(parcel("990101_1.0001.3", 17)), "SJ");
  assert.equal(acts.length, 1);
  assert.deepEqual(parcelPoints({ ...both, parcel_count: 3 }), []);
  assert.deepEqual(parcelPoints({ parcel_count: 1, lat: 50, lon: 17 }), [{ lat: 50, lng: 17 }]);
  assert.deepEqual(parcelPoints({ parcel_count: 2, lat: 50, lon: 17 }), []);
});

test("gmina bez planu ogólnego przestaje być pytana, a plan jeszcze nieobowiązujący nie daje strefy", async () => {
  const none = service(() => []);
  for (let i = 1; i <= 6; i++) assert.equal(await none.load(parcel("990201_1.0001." + i, 17)), "");
  assert.equal(none.points.length, 3);
  const later = service(() => [plan, zone("1SJ")], "2027-02-01");
  assert.equal(await later.load(parcel("990101_1.0001.1", 17)), "");
  const broken = createPlanZones({ fetchImpl: async () => new Response("", { status: 500 }) });
  await assert.rejects(broken(parcel("990101_1.0001.1", 17)));
});

test("filtr łączy wpis z rejestru i strefę, a strefa nie zastępuje wpisu", () => {
  assert.equal(inPlanGroup({ plan_use: "budownictwoMieszkanioweJednorodzinne;las" }, "single"), true);
  assert.equal(inPlanGroup({ plan_use: "", plan_zone: "SJ;SO" }, "single"), true);
  assert.equal(inPlanGroup({ plan_use: "", plan_zone: "" }, "single"), false);
  assert.equal(inPlanGroup({ plan_use: "las", plan_zone: "SJ" }, "single"), false);
  const view = readFileSync(new URL("../app/js/modules/rcn/view.html", import.meta.url), "utf8");
  const options = [...view.matchAll(/value="(group:\w+)">([^<]+)</g)].map(([, value, label]) => [planGroupOf(value), label]);
  assert.deepEqual(options, Object.entries(PLAN_GROUPS).map(([key, { label }]) => [key, label]));
  assert.equal(planGroupOf("las"), "");
});

test("Excel ma osobną kolumnę strefy, Word opisuje filtr, a oferty nie są porównywane po zawężeniu", () => {
  const analysis = selectRcnRates([{ rate_class: "confirmed", comparable_rate: 100, plan_use: "innyNiewymieniony", plan_zone: "SJ" }]);
  const headers = rcnTransactionHeaders(analysis), [row] = rcnTransactionRows(analysis);
  assert.equal(headers.length, row.length);
  assert.deepEqual([row[headers.indexOf("Przeznaczenie w planie")], row[headers.indexOf("Strefa planu ogólnego")]], ["inne", "zabudowa jednorodzinna (SJ)"]);
  const text = "Analizę oparto na transakcjach z rejestru.";
  assert.match(reportTextEditor({ kind: "land", unit: "", trend: "", count: 1, purpose: "usługi i handel" })(text), /o przeznaczeniu: usługi i handel\.$/);
  assert.equal(reportTextEditor({ kind: "land", unit: "", trend: "", count: 1, purpose: "" })(text), text);
  const location = { gmina: { terc7: "9901011", name: "Testowo" }, powiat: { name: "a" }, voivodeship: { name: "b" } };
  const params = { layer: "dzialki", land_record_mode: "unbuilt_land", area_admin_level: "gmina", gmina_teryt6: "990101" };
  assert.ok(offersTarget(location, params, ""));
  assert.equal(offersTarget(location, { ...params, plan_group: "single" }, ""), null);
});
