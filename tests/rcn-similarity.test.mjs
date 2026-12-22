import assert from "node:assert/strict";
import test from "node:test";
import { rankSimilar } from "../app/js/modules/rcn/similarity.js";

const place = { name: "Testowo" }, street = { name: "ul. Przykładowa", number: "1" };
const address = { place, street, point: { lat: 53, lon: 20, role: "address" } };
const scores = (rows, params, location, built = false) => rankSimilar(rows, params, location, built).map(row => [row.id, row.similarity_score]);

test("podobieństwo na ekranie liczy powierzchnię, odległość i rynek jak raport Word", () => {
  const rows = [
    { id: "daleko", rate_area: 500, lat: 53.1, lon: 20, market: "wtorny" },
    { id: "bez położenia", rate_area: 500, lat: null, lon: null, market: "wtorny" },
    { id: "blisko", rate_area: 520, lat: 53, lon: 20, market: "wtorny" },
    { id: "inny rynek", rate_area: 500, lat: 53, lon: 20, market: "pierwotny" },
  ];
  const params = { subject_area: "500", market: "wtorny" };
  assert.deepEqual(scores(rows, params, address), [["blisko", 98], ["inny rynek", 85], ["daleko", 65], ["bez położenia", 65]]);
  // Bez rynku w filtrach nikt nie traci za rynek, a wagi są przeliczane do 100%.
  assert.deepEqual(scores(rows, { subject_area: "500", w_area: "0", w_location: "10", w_market: "10" }, address),
    [["blisko", 100], ["inny rynek", 100], ["daleko", 50], ["bez położenia", 50]]);
  assert.equal(rows[0].similarity_score, undefined);
});

test("zaokrąglenie podobieństwa jest takie jak w raporcie Word", () => {
  const rows = [57.6, 59.1, 59.22, 59.7].map(area => ({ id: area, rate_area: area, distance_m: 1500 }));
  // Wartości z tego samego wzoru w Pythonie: dokładne 64,25 daje 64,2, a 64,75 daje 64,8.
  assert.deepEqual(scores(rows, { subject_area: "60" }, null), [[59.7, 64.8], [59.22, 64.3], [59.1, 64.2], [57.6, 63]]);
});

test("bez działki i adresu podobieństwo ma dotychczasową ocenę lokalizacji", () => {
  const rows = [{ id: 1, rate_area: 100, street: "Długa" }, { id: 2, rate_area: 100, street: "Krótka" }, { id: 3, rate_area: 100, distance_m: 750 }];
  assert.deepEqual(scores(rows, { subject_area: "100" }, null), [[1, 89.5], [2, 89.5], [3, 82.5]]);
  assert.deepEqual(scores(rows.slice(0, 2), { subject_area: "100", street: "Krótka" }, address), [[2, 100], [1, 65]]);
  assert.deepEqual(scores(rows.slice(0, 1), {}, null), [[1, 72]]);
});

test("po wybraniu jednostki domy porównuje się powierzchnią porównawczą, a nie działką", () => {
  const rows = [
    { id: "ta sama działka", act_parcels_area_total_m2: 600, rate_area: 384, lat: 53, lon: 20 },
    { id: "ten sam dom", act_parcels_area_total_m2: 1200, rate_area: 192, lat: 53, lon: 20 },
    { id: "bez jednostki", act_parcels_area_total_m2: 600, rate_area: null, lat: 53, lon: 20 },
  ];
  const unit = params => rankSimilar(rows, params, address, true, 192).map(row => [row.id, row.similarity_score]);
  const expected = [["ten sam dom", 100], ["bez jednostki", 82.5], ["ta sama działka", 50]];
  assert.deepEqual(unit({ subject_area: "600" }), expected);
  assert.deepEqual(unit({}), expected);
  assert.deepEqual(scores(rows, { subject_area: "600" }, address, true), [["ta sama działka", 100], ["bez jednostki", 100], ["ten sam dom", 50]]);
});

test("grunt zabudowany porównuje powierzchnię działek z aktu", () => {
  const row = { id: 1, area: 100, rate_area: 80, act_parcels_area_total_m2: 500, lat: 53, lon: 20 };
  assert.deepEqual(scores([row], { subject_area: "500" }, address, true), [[1, 100]]);
  assert.deepEqual(scores([{ ...row, rate_area: null }], { subject_area: "100" }, address), [[1, 100]]);
});
