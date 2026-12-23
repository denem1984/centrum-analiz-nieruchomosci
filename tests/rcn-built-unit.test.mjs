import test from "node:test";
import assert from "node:assert/strict";
import { applyBuiltUnit, excludeExtremes, subjectUnit, missingFloorsFirst } from "../app/js/modules/rcn/built-unit.js";
import { prepareRcnRecords, reviewRcnRows } from "../app/js/modules/rcn/records.js";
import { qualificationFacts, rcnTransactionRows, selectRcnRates, wordExportRecords } from "../app/js/modules/rcn/rates.js";

const mode = "grunt_zabudowany";
const base = { layer: "dzialki", is_built_land: true, price: 800_000, area: 900, date: "2026-05-01", building_count: 1 };
const rows = prepareRcnRecords([
  { ...base, transaction_id: "A", building_area: 160, building_area_complete: true, building_footprint_area: 100, building_footprint_count: 1 },
  { ...base, transaction_id: "B", building_footprint_area: 125, building_footprint_count: 1 },
  { ...base, transaction_id: "C", building_count: 2, building_footprint_area: 80, building_footprint_count: 1 },
  { ...base, transaction_id: "D", building_footprint_area: 100, building_footprint_count: 1, ownership_share: "1/2" },
], mode);
const run = (unit, options) => selectRcnRates(reviewRcnRows(applyBuiltUnit(rows, unit, options), mode));
const rates = analysis => Object.fromEntries(analysis.records.map(row => [row.transaction_id, row.comparable_rate]));
const ids = analysis => analysis.rows.map(row => row.transaction_id).join("");

test("powierzchnia użytkowa pokazuje wyłącznie transakcje, które ją podają", () => {
  const analysis = run("usable");
  assert.equal(ids(analysis), "A");
  assert.deepEqual(rates(analysis), { A: 5000 });
});

test("powierzchnia zabudowy porównuje tylko domy z jedną kondygnacją", () => {
  const unknown = run("footprint");
  assert.equal(ids(unknown), "ABD");
  assert.deepEqual([rates(unknown), unknown.rows[0].rate_reason], [{}, "floors_unknown"]);
  assert.deepEqual(rates(run("footprint", { floors: new Map([["A", 1], ["B", 1]]) })), { A: 8000, B: 6400 });
  const analysis = run("footprint", { floors: new Map([["A", 2], ["B", 1]]) });
  assert.deepEqual([rates(analysis), analysis.rows[0].rate_reason], [{ B: 6400 }, "multi_storey"]);
});

test("domy bez liczby kondygnacji są na początku listy, a pominięte zostają na swoim miejscu", () => {
  const rows = [["1", ""], ["2", "floors_unknown"], ["3", "multi_storey"], ["4", "floors_unknown"], ["5", "floors_unknown"]]
    .map(([id, rate_reason]) => ({ id, rate_reason }));
  const order = missingFloorsFirst(rows, row => row.id === "4").map(row => row.id).join("");
  assert.equal(order, "25134");
  assert.equal(rows.map(row => row.id).join(""), "12345");
});

test("same ceny obejmują wszystkie domy i nie podają ceny za m²", () => {
  const analysis = run("none");
  assert.equal(ids(analysis), "ABCD");
  assert.deepEqual(rates(analysis), { A: 800_000, B: 800_000, C: 800_000 });
  assert.equal(analysis.active.median, 800_000);
  const [word] = wordExportRecords(analysis, true);
  assert.deepEqual([word.price, word.price_m2, word.building_price_m2, word.comparable_rate, word.area], [800_000, null, null, null, 900]);
  const facts = Object.fromEntries(qualificationFacts(analysis));
  assert.equal(facts["Jednostka porównawcza"], "brak, ceny całych transakcji");
  assert.match(facts["Tylko potwierdzone"], /zł$/);
  assert.equal(rcnTransactionRows(analysis)[0][6], null);
  assert.equal(rcnTransactionRows(run("usable"))[0][6], 5000);
});

test("przelicznik bierze 100% zabudowy przy jednej kondygnacji, a wyżej mnoży przez kondygnacje i 0,8", () => {
  const empty = run("converted");
  assert.deepEqual(rates(empty), {});
  assert.equal(empty.rows[0].rate_reason, "floors_unknown");
  const analysis = run("converted", { floors: new Map([["A", 2], ["B", 1]]) });
  assert.deepEqual(rates(analysis), { A: 5000, B: 6400 });
  const [word] = wordExportRecords(analysis, true);
  assert.equal(word.building_estimated_area, 160);
  assert.equal(word.building_area, null);
  assert.equal(word.building_area_basis, "estimated_footprint_floors");
  assert.equal(word.area, 900);
});

test("dom z garażem dzieli cenę przez powierzchnię samego domu", () => {
  const both = { ...rows[0], transaction_id: "G", building_count: 2, building_footprint_count: 2, building_footprint_area: 125, building_types: "mieszkalny, transportu i łączności" };
  const apply = (unit, options) => applyBuiltUnit([both], unit, options)[0];
  const found = new Map([["G", { footprint: 100, floors: 2 }]]), low = new Map([["G", { footprint: 100, floors: 1 }]]);
  assert.equal(apply("converted", { found }).comparable_rate, 5000);
  assert.equal(apply("converted", { found }).building_footprint_area, 100);
  assert.equal(apply("usable", { found }).building_footprint_area, 125);
  assert.equal(apply("footprint", { found: low }).comparable_rate, 8000);
  assert.equal(apply("footprint", { found }).rate_reason, "multi_storey");
  assert.equal(apply("footprint").rate_reason, "house_unknown");
  assert.equal(apply("converted").rate_reason, "house_unknown");
  const typed = apply("converted", { floors: new Map([["G", 2]]), found: new Map([["G", { footprint: null, floors: null }]]) });
  assert.deepEqual([typed.comparable_rate ?? null, typed.rate_reason], [null, "house_unknown"]);
  assert.equal(apply("converted", { found: new Map([["G", { footprint: 100, floors: null }]]) }).rate_reason, "floors_unknown");
});

test("transakcja bez zabudowy i położenia korzysta z danych ewidencji", () => {
  const empty = { ...rows[0], transaction_id: "H", building_footprint_area: null, building_footprint_count: 0, lat: null, lon: null };
  assert.equal(applyBuiltUnit([empty], "converted").length, 0);
  const [filled] = applyBuiltUnit([empty], "converted", { found: new Map([["H", { footprint: 100, floors: 2, lat: 53, lon: 20 }]]) });
  assert.deepEqual([filled.comparable_rate, filled.lat, filled.lon], [5000, 53, 20]);
});

test("wybór jednostki nie zmienia pobranych transakcji", () => {
  run("converted", { floors: new Map([["A", 2]]) });
  assert.equal(rows[0].built_unit, undefined);
});

test("skrajne ceny wypadają ze statystyk, a mała próba zostaje bez zmian", () => {
  const sample = Array.from({ length: 12 }, (_, i) => ({ rate_class: "confirmed", comparable_rate: 5000 + i * 200 }));
  const all = excludeExtremes([...sample, { rate_class: "confirmed", comparable_rate: 1 }, { rate_class: "confirmed", comparable_rate: 300_000 }], row => row.comparable_rate);
  assert.deepEqual(all.map(row => row.rate_class === "excluded"), [...sample.map(() => false), true, true]);
  assert.equal(excludeExtremes([{ rate_class: "confirmed", comparable_rate: 1 }], row => row.comparable_rate)[0].rate_class, "confirmed");
});

test("moja nieruchomość jest liczona w tej samej jednostce i wskazuje wymagane pola", () => {
  assert.deepEqual(subjectUnit("", {}), { area: null, missing: [] });
  assert.deepEqual(subjectUnit("usable", { usable: "" }).missing, ["usable"]);
  assert.deepEqual(subjectUnit("converted", { footprint: "100" }).missing, ["floors"]);
  assert.equal(subjectUnit("converted", { footprint: "100", floors: "2" }).area, 160);
  assert.equal(subjectUnit("converted", { footprint: "100", floors: "1" }).area, 100);
  assert.deepEqual(subjectUnit("none", { usable: "90", footprint: "100", floors: "2" }), { area: null, missing: [] });
  assert.deepEqual(subjectUnit("footprint", { footprint: "100" }).missing, ["floors"]);
  assert.deepEqual(subjectUnit("footprint", { footprint: "100", floors: "1" }), { area: 100, missing: [] });
  assert.deepEqual(subjectUnit("footprint", { footprint: "100", floors: "2" }), { area: null, missing: [], multiStorey: true });
});
