import assert from "node:assert/strict";
import test from "node:test";
import { areaFilterMode, filterByArea } from "../app/js/modules/rcn/similar-filter.js";
import { filtersText } from "../app/js/modules/rcn/report-filters.js";
import { HOME_BUILDINGS } from "../app/js/modules/rcn/price-chart.js";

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
  // Bez danych własnego domu nic nie odpada, a działka nie zastępuje brakującej powierzchni.
  assert.deepEqual(ids({ ...own, unitArea: null }), rows.map(row => row.id));
});

test("domy z danymi własnej nieruchomości mają domyślnie tolerancję, a wybór użytkownika ma pierwszeństwo", () => {
  assert.equal(areaFilterMode(null, 192), "tolerance");
  assert.equal(areaFilterMode(null, null), "all");
  for (const chosen of ["all", "range"]) assert.equal(areaFilterMode(chosen, 192), chosen);
});

test("własny zakres dotyczy powierzchni wybranej jednostki", () => {
  assert.deepEqual(ids({ mode: "range", min: "150", max: "250", unit: "converted" }), ["ten sam dom"]);
  assert.deepEqual(ids({ mode: "range", min: "250", max: "", unit: "footprint" }), ["ta sama działka"]);
  assert.deepEqual(ids({ mode: "range", min: "", max: "700", unit: "" }), ["ta sama działka", "bez kondygnacji"]);
  assert.equal(filterByArea(rows, { mode: "range", min: "", max: "", unit: "converted" }), rows);
});

test("dom czekający na kondygnacje zostaje na liście tylko przy filtrze według jednostki", () => {
  const awaiting = row => row.rate_area == null, own = { mode: "tolerance", tolerance: "20", unit: "converted", awaiting };
  assert.deepEqual(ids({ ...own, unitArea: 192 }), ["ten sam dom", "bez kondygnacji"]);
  assert.deepEqual(ids({ ...own, mode: "range", min: "150", max: "250" }), ["ten sam dom", "bez kondygnacji"]);
  assert.deepEqual(ids({ ...own, subjectArea: "1200", unitArea: null }), rows.map(row => row.id));
});

test("granice tolerancji są włączone, a „wszystkie” nic nie odrzuca", () => {
  const edge = [79.9, 80, 120, 120.1].map(area => ({ area }));
  assert.deepEqual(filterByArea(edge, { mode: "tolerance", tolerance: "20", subjectArea: "100", unit: "" }).map(row => row.area), [80, 120]);
  assert.equal(filterByArea(rows, { mode: "all", subjectArea: "600", unit: "converted", unitArea: 192 }), rows);
});

test("raport wymienia tylko użyte filtry", () => {
  const label = (id, value) => ({ wtorny: "rynek wtórny", uzytkowanieWieczyste: "użytkowanie wieczyste", gruntyRolne: "grunty rolne", "only:mieszkalny": "tylko mieszkalny" })[value];
  const text = (params, options = {}) => filtersText(params, { unit: "", unitArea: null, label, ...options }).replaceAll("\u00a0", " ");
  const land = { land_record_mode: "unbuilt_land", similar_mode: "false" };
  assert.equal(text({ ...land, subject_area: "1065", subject_area_filter_mode: "tolerance" }), "");
  assert.equal(text({ ...land, area_min: "500", area_max: "2000", market: "wtorny" }), "powierzchnia 500 – 2 000 m²; rynek wtórny");
  assert.equal(text({ ...land, area_min: "500", price_max: "300000", right: "uzytkowanieWieczyste", land_use: "gruntyRolne" }),
    "powierzchnia od 500 m²; cena do 300 000 zł; użytkowanie wieczyste; użytek: grunty rolne");
  assert.equal(text({ ...land, similar_mode: "true", subject_area: "1000", subject_area_filter_mode: "tolerance", area_tolerance: "20", area_max: "1100", price_m2_min: "50" }),
    "powierzchnia 800 – 1 100 m²; stawka od 50 zł/m²");
  const built = { land_record_mode: "built_land", building_type: HOME_BUILDINGS, similar_mode: "true", subject_area_filter_mode: "tolerance", area_tolerance: "10" };
  assert.equal(text(built, { unit: "converted", unitArea: 200 }), "powierzchnia porównawcza 180 – 220 m²");
  assert.equal(text(built, { unit: "none", unitArea: 200 }), "");
  assert.equal(text({ ...built, building_type: "only:mieszkalny" }, { unit: "none" }), "budynki: tylko mieszkalny");
  assert.equal(text({ ...built, building_type: undefined }, { unit: "none" }), "wszystkie rodzaje budynków");
});
