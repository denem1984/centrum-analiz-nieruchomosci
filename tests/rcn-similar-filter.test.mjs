import assert from "node:assert/strict";
import test from "node:test";
import { areaFilterMode, filterByArea } from "../app/js/modules/rcn/similar-filter.js";

const rows = [
  { id: "ta sama działka", area: 600, rate_area: 384 },
  { id: "ten sam dom", area: 1200, rate_area: 200 },
  { id: "bez kondygnacji", area: 600, rate_area: null },
];
const ids = options => filterByArea(rows, options).map(row => row.id);

test("po wybraniu jednostki tolerancja porównuje powierzchnię porównawczą", () => {
  const own = { mode: "tolerance", tolerance: "20", subjectArea: "600", unit: "converted" };
  assert.deepEqual(ids({ ...own, unitArea: 192 }), ["ten sam dom"]);
  assert.deepEqual(ids({ ...own, subjectArea: "", unitArea: 192 }), ["ten sam dom"]);
  // Bez danych własnej nieruchomości zostaje porównanie działek.
  assert.deepEqual(ids({ ...own, unitArea: null }), ["ta sama działka", "bez kondygnacji"]);
  assert.deepEqual(ids({ ...own, subjectArea: "", unitArea: null }), rows.map(row => row.id));
});

test("domy z danymi własnej nieruchomości mają domyślnie tolerancję, a wybór użytkownika ma pierwszeństwo", () => {
  assert.equal(areaFilterMode(null, 192), "tolerance");
  assert.equal(areaFilterMode(null, null), "all");
  for (const chosen of ["all", "range"]) assert.equal(areaFilterMode(chosen, 192), chosen);
});

test("własny zakres dotyczy powierzchni wybranej jednostki", () => {
  assert.deepEqual(ids({ mode: "range", min: "150", max: "250", unit: "converted" }), ["ten sam dom"]);
  assert.deepEqual(ids({ mode: "range", min: "250", max: "", unit: "footprint" }), ["ta sama działka"]);
  for (const unit of ["", "none"]) assert.deepEqual(ids({ mode: "range", min: "", max: "700", unit }), ["ta sama działka", "bez kondygnacji"]);
  assert.equal(filterByArea(rows, { mode: "range", min: "", max: "", unit: "converted" }), rows);
});

test("dom czekający na kondygnacje zostaje na liście tylko przy filtrze według jednostki", () => {
  const awaiting = row => row.rate_area == null, own = { mode: "tolerance", tolerance: "20", unit: "converted", awaiting };
  assert.deepEqual(ids({ ...own, unitArea: 192 }), ["ten sam dom", "bez kondygnacji"]);
  assert.deepEqual(ids({ ...own, mode: "range", min: "150", max: "250" }), ["ten sam dom", "bez kondygnacji"]);
  assert.deepEqual(ids({ ...own, subjectArea: "1200", unitArea: null }), ["ten sam dom"]);
});

test("granice tolerancji są włączone, a „wszystkie” nic nie odrzuca", () => {
  const edge = [79.9, 80, 120, 120.1].map(area => ({ area }));
  assert.deepEqual(filterByArea(edge, { mode: "tolerance", tolerance: "20", subjectArea: "100", unit: "" }).map(row => row.area), [80, 120]);
  assert.equal(filterByArea(rows, { mode: "all", subjectArea: "600", unit: "converted", unitArea: 192 }), rows);
});
