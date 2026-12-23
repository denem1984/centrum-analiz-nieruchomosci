import assert from "node:assert/strict";
import test from "node:test";
import { rankSimilar, serviceWeights, similarityWeights } from "../app/js/modules/rcn/similarity.js";

const place = { name: "Testowo" }, street = { name: "ul. Przykładowa", number: "1" };
const address = { place, street, point: { lat: 53, lon: 20, role: "address" } };
const scores = (rows, params, location, built = false) => rankSimilar(rows, params, location, built).map(row => [row.id, row.similarity_score]);

test("podobieństwo na ekranie liczy powierzchnię i odległość jak raport Word", () => {
  const rows = [
    { id: "daleko", rate_area: 500, lat: 53.1, lon: 20, market: "wtorny" },
    { id: "bez położenia", rate_area: 500, lat: null, lon: null, market: "wtorny" },
    { id: "blisko", rate_area: 520, lat: 53, lon: 20, market: "wtorny" },
    { id: "inny rynek", rate_area: 500, lat: 53, lon: 20, market: "pierwotny" },
  ];
  const params = { subject_area: "500", market: "wtorny" };
  assert.deepEqual(scores(rows, params, address), [["inny rynek", 100], ["blisko", 97.6], ["daleko", 60], ["bez położenia", 60]]);
  // Wagi są przeliczane do 100%.
  assert.deepEqual(scores(rows, { subject_area: "500", w_area: "10", w_location: "10" }, address),
    [["inny rynek", 100], ["blisko", 98], ["daleko", 50], ["bez położenia", 50]]);
  assert.equal(rows[0].similarity_score, undefined);
});

test("usługa Worda dostaje te same wagi co ekran, a rynek ma zero", () => {
  assert.deepEqual(serviceWeights({ market: "wtorny" }), { market: "wtorny", w_area: "60", w_location: "40", w_market: "0" });
  assert.deepEqual(serviceWeights({ w_area: "30", w_location: "-5", w_market: "15" }), { w_area: "30", w_location: "0", w_market: "0" });
  assert.deepEqual(similarityWeights({ w_area: "30", w_location: "10" }), [75, 25]);
});

test("zaokrąglenie podobieństwa jest takie jak w raporcie Word", () => {
  const rows = [57.6, 59.1, 59.22, 59.7].map(area => ({ id: area, rate_area: area, distance_m: 1500 }));
  // Wartości z tego samego wzoru w Pythonie: dokładne 49,25 daje 49,2, a 49,75 daje 49,8.
  assert.deepEqual(scores(rows, { subject_area: "60", w_area: "50", w_location: "50" }, null), [[59.7, 49.8], [59.22, 49.4], [59.1, 49.2], [57.6, 48]]);
});

test("bez działki i adresu podobieństwo ma dotychczasową ocenę lokalizacji", () => {
  const rows = [{ id: 1, rate_area: 100, street: "Długa" }, { id: 2, rate_area: 100, street: "Krótka" }, { id: 3, rate_area: 100, distance_m: 750 }];
  assert.deepEqual(scores(rows, { subject_area: "100" }, null), [[1, 88], [2, 88], [3, 80]]);
  assert.deepEqual(scores(rows.slice(0, 2), { subject_area: "100", street: "Krótka" }, address), [[2, 100], [1, 60]]);
  assert.deepEqual(scores(rows.slice(0, 1), {}, null), [[1, 67]]);
});

test("po wybraniu jednostki domy porównuje się powierzchnią porównawczą, a nie działką", () => {
  const rows = [
    { id: "ta sama działka", act_parcels_area_total_m2: 600, rate_area: 384, lat: 53, lon: 20 },
    { id: "ten sam dom", act_parcels_area_total_m2: 1200, rate_area: 192, lat: 53, lon: 20 },
    { id: "bez jednostki", act_parcels_area_total_m2: 600, rate_area: null, lat: 53, lon: 20 },
  ];
  const unit = params => rankSimilar(rows, params, address, true, 192).map(row => [row.id, row.similarity_score]);
  const expected = [["ten sam dom", 100], ["bez jednostki", 79], ["ta sama działka", 40]];
  assert.deepEqual(unit({ subject_area: "600" }), expected);
  assert.deepEqual(unit({}), expected);
  assert.deepEqual(scores(rows, { subject_area: "600" }, address, true), [["ta sama działka", 100], ["bez jednostki", 100], ["ten sam dom", 40]]);
});

test("grunt zabudowany porównuje powierzchnię działek z aktu", () => {
  const row = { id: 1, area: 100, rate_area: 80, act_parcels_area_total_m2: 500, lat: 53, lon: 20 };
  assert.deepEqual(scores([row], { subject_area: "500" }, address, true), [[1, 100]]);
  assert.deepEqual(scores([{ ...row, rate_area: null }], { subject_area: "100" }, address), [[1, 100]]);
});
