import test from "node:test";
import assert from "node:assert/strict";
import { subjectHouse } from "../app/js/modules/rcn/building-floors.js";
import { similarHouseValue } from "../app/js/modules/rcn/house-value.js";
import { similarText, subjectFacts } from "../app/js/modules/rcn/report-word-subject.js";

const house = (comparable_rate, rate_area, building_floors, far = 0) => ({ comparable_rate, rate_area, building_floors, far });
const two = [5000, 5200, 5400, 5600, 5800].map((rate, i) => house(rate, 150 + i * 5, 2, i));

test("wartość wynika z domów tej samej grupy kondygnacji i zbliżonej powierzchni", () => {
  const other = [house(9000, 150, 1), house(9100, 150, 1), house(3000, 400, 2), house(null, 150, 2), house(7000, 150, null)];
  const result = similarHouseValue([...other, ...two], { area: 160, floors: 2 });
  assert.deepEqual([result.count, result.rate, result.value], [5, 5400, 864_000]);
  assert.deepEqual(result.rows, two);
  assert.deepEqual([result.low, result.high].map(Math.round), [832_000, 896_000]);
  assert.equal(similarHouseValue([...other, ...two], { area: 100, floors: 1 }), null);
  assert.equal(similarHouseValue(two, { area: null, floors: 2 }), null);
  // Za mało domów o zbliżonej powierzchni: zostaje cała grupa kondygnacji.
  assert.equal(similarHouseValue(two, { area: 60, floors: 2 }).rate, 5400);
});

test("przy znanym położeniu liczy się 15 najbliższych domów", () => {
  const rows = Array.from({ length: 30 }, (_, i) => house(i < 15 ? 5000 : 9000, 150, 2, i));
  const near = similarHouseValue(rows, { area: 150, floors: 2, distanceOf: row => row.far });
  assert.deepEqual([near.count, near.rate], [15, 5000]);
  assert.deepEqual(near.rows, rows.slice(0, 15));
  assert.equal(similarHouseValue(rows, { area: 150, floors: 2, distanceOf: () => null }), null);
  assert.equal(similarHouseValue(rows, { area: 150, floors: 2 }).count, 30);
});

test("raport podaje wartość według podobnych domów", () => {
  const similar = { value: 864_000, low: 832_000, high: 896_000, count: 15 };
  assert.equal(similarText(similar).replace(/\u00a0/g, " "), "864 000 zł (przedział 832 000 zł – 896 000 zł, podobne domy: 15)");
  assert.equal(subjectFacts({ unit: "converted", unitArea: 160, own: 5000, formula: "", similar }).length, 3);
  assert.equal(subjectFacts({ unit: "converted", unitArea: 160, own: 5000, formula: "" }).length, 2);
});

test("dane mojego domu pochodzą z jedynego budynku mieszkalnego przy adresie", async () => {
  const building = (type, x, floors) => `<ms:budynki gml:id="b"><gml:Polygon gml:id="p"><gml:posList>${[[x, 0], [x + 10, 0], [x + 10, 12], [x, 12], [x, 0]].map(([e, n]) => n + " " + e).join(" ")}</gml:posList></gml:Polygon><ms:RODZAJ>${type}</ms:RODZAJ><ms:KONDYGNACJE_NADZIEMNE>${floors}</ms:KONDYGNACJE_NADZIEMNE></ms:budynki>`;
  const find = (role, ...list) => subjectHouse({ point: { role, lat: 53, lon: 20 } }, { project: () => [5, 5],
    fetchImpl: async url => new Response(url.includes("GetFeatureInfo") ? "<td>liczbaKondygnacji</td><td>1</td>" : list.join("")) });
  assert.deepEqual(await find("address", building("m", 0, 2), building("m", 12, 1), building("g", 0, 1)), { footprint: 120, floors: 2 });
  assert.deepEqual(await find("address", building("m", 8, "")), { footprint: 120, floors: 1 });
  assert.equal(await find("address", building("m", 8, 2), building("m", -8, 2)), null);
  assert.equal(await find("address", building("g", 0, 1)), null);
  assert.equal(await find("street", building("m", 0, 2)), null);
});
