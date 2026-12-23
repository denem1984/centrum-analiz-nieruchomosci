import test from "node:test";
import assert from "node:assert/strict";
import { premisesBuilding } from "../app/js/modules/rcn/building-floors.js";
import { applyBuiltUnit, transactionKey } from "../app/js/modules/rcn/built-unit.js";
import { homeCandidates, premisesQuery } from "../app/js/modules/rcn/premises-homes.js";
import { selectRcnRates, wordExportRecords } from "../app/js/modules/rcn/rates.js";
import { reviewRcnRows } from "../app/js/modules/rcn/records.js";

const premise = { layer: "lokale", transaction_id: "T", local_id: "286201_1.0001.1_BUD.1_LOK", function: "mieszkalna", floor: 1, area: 100, price: 800_000,
  price_m2: 8000, price_source: "lok_cena_brutto", lat: 53, lon: 20, date: "2026-05-01", right: "wlasnoscLokaluWrazZPrawemZwiazanym" };
const second = { ...premise, local_id: "286201_1.0001.2_BUD.1_LOK", area: 125, price: 750_000, price_m2: 6000 };

test("zapytanie o domy sprzedane jako lokale zachowuje obszar i okres, a pomija filtry działek", () => {
  const query = premisesQuery("layer=dzialki&land_record_mode=built_land&building_type=only:mieszkalny&right=x&price_min=5&area_max=9&gmina=Alfa&date_from=2026-01-01&market=wtorny");
  assert.deepEqual(Object.fromEntries(query), { layer: "lokale", gmina: "Alfa", date_from: "2026-01-01", market: "wtorny",
    property_kind: "nieruchomoscLokalowa", function: "mieszkalna" });
});

test("kandydat to lokal mieszkalny od 80 m² na pierwszej kondygnacji z pewną ceną", () => {
  const other = [{ area: 79, price_m2: 800_000 / 79 }, { floor: 2 }, { floor: null }, { function: "inna" }, { lat: null }, { ownership_share: "1/2" }];
  assert.equal(homeCandidates([premise, ...other.map(change => ({ ...premise, ...change }))], "").length, 1);
  const wholeAct = { ...premise, price_source: "tran_cena_brutto" };
  assert.equal(homeCandidates([wholeAct], "")[0].price, 800_000);
  assert.equal(homeCandidates([wholeAct, { ...second, price_source: "tran_cena_brutto" }], "").length, 0);
  assert.equal(homeCandidates([premise], "price_max=700000").length, 0);
  assert.equal(homeCandidates([premise], "price_min=700000&price_max=900000").length, 1);
});

test("dom sprzedany jako lokal liczy się tylko w powierzchni użytkowej i małym budynku", () => {
  const rows = homeCandidates([premise, second], "");
  const keys = rows.map(transactionKey);
  const run = (unit, sizes) => selectRcnRates(reviewRcnRows(applyBuiltUnit(rows, unit, { defaultFloors: "2",
    found: new Map(sizes.map((building, i) => [keys[i], { building }])) }), "grunt_zabudowany"));
  // Dwa domy z jednego aktu to dwie osobne transakcje.
  assert.deepEqual(run("usable", [143, 200]).records.map(row => row.comparable_rate), [8000, 6000]);
  assert.deepEqual(run("usable", [143, 300]).records.map(row => row.comparable_rate), [8000]);
  assert.equal(run("usable", [null]).rows.length, 0);
  for (const unit of ["none", "footprint", "converted"]) assert.equal(run(unit, [143, 200]).rows.length, 0);
  const [word] = wordExportRecords(run("usable", [143, 200]), true);
  assert.deepEqual([word.building_area, word.area, word.price], [100, null, 800_000]);
});

test("powierzchnia budynku pochodzi z budynku mieszkalnego w punkcie lokalu", async () => {
  const building = (type, x) => `<ms:budynki gml:id="b"><gml:Polygon gml:id="p"><gml:posList>${[[x, 0], [x + 10, 0], [x + 10, 12], [x, 12], [x, 0]].map(([e, n]) => n + " " + e).join(" ")}</gml:posList></gml:Polygon><ms:RODZAJ>${type}</ms:RODZAJ></ms:budynki>`;
  const size = async (...list) => (await premisesBuilding(premise, { project: () => [5, 5], fetchImpl: async () => new Response(list.join("")) })).building;
  assert.equal(await size(building("m", 20), building("m", 0)), 120);
  assert.equal(await size(building("h", 0)), null);
  assert.equal(await size(building("m", 20)), null);
});
