import test from "node:test";
import assert from "node:assert/strict";
import { createParcelAreas, missingParts } from "../app/js/modules/dzialki/parcel-areas.js";

const area = (south, west, north, east) => ({ south, west, north, east });
const parcel = (x, y) => ({ type: "Feature", properties: { id_dzialki: x + "/" + y },
  geometry: { type: "Polygon", coordinates: [[[x + .1, y + .1], [x + .9, y + .1], [x + .9, y + .9], [x + .1, y + .9], [x + .1, y + .1]]] } });
// Zmyślona usługa: jedna działka w każdej kratce 1 × 1.
function service() {
  const asked = [];
  return { asked, request: async (box) => {
    asked.push(box);
    const features = [];
    for (let x = Math.floor(box.west); x < box.east; x += 1) for (let y = Math.floor(box.south); y < box.north; y += 1) features.push(parcel(x, y));
    return { features, truncated: false };
  } };
}
const ids = (features) => features.map((feature) => feature.properties.id_dzialki).sort();

test("przybliżenie i powrót do szerszego widoku korzystają z pamięci", async () => {
  const areas = createParcelAreas(), { asked, request } = service();
  assert.equal(areas.find(area(0, 0, 10, 10)), null);
  assert.equal((await areas.load(area(0, 0, 10, 10), request)).features.length, 100);
  assert.deepEqual(ids(areas.find(area(2, 2, 4, 4))), ["2/2", "2/3", "3/2", "3/3"]);
  assert.equal(areas.find(area(0, 0, 10, 10)).length, 100);
  assert.equal(areas.find(area(5, 5, 11, 9)), null);
  assert.equal(asked.length, 1);
  areas.clear();
  assert.equal(areas.find(area(2, 2, 4, 4)), null);
});

test("przesunięcie mapy pobiera tylko brakujący pas i daje komplet bez powtórzeń", async () => {
  const areas = createParcelAreas(), { asked, request } = service();
  await areas.load(area(0, 0, 10, 10), request);
  const box = area(2, 3, 12, 13);
  const { features } = await areas.load(box, request);
  assert.deepEqual(asked.slice(1), [area(10, 3, 12, 13), area(2, 10, 10, 13)]);
  assert.deepEqual(ids(features), ids((await service().request(box)).features));
  assert.equal(areas.find(box).length, 100);
  await areas.load(area(50, 50, 60, 60), request);
  assert.deepEqual(asked.at(-1), area(50, 50, 60, 60), "odległe miejsce pobierane jest w całości");
});

test("niepełny wynik i błąd nie trafiają do pamięci", async () => {
  const areas = createParcelAreas(), { request } = service(), wide = area(0, 0, 10, 10);
  assert.equal((await areas.load(wide, async () => ({ features: [parcel(1, 1)], truncated: true }))).truncated, true);
  assert.equal(areas.find(wide), null);
  await assert.rejects(areas.load(wide, async () => { throw new Error("sieć"); }), /sieć/);
  assert.equal(areas.find(wide), null);
  await areas.load(wide, async () => ({ features: [], truncated: false }));
  assert.equal(areas.find(wide), null, "pusty wynik jest sprawdzany ponownie");
  await areas.load(wide, request);
  await assert.rejects(areas.load(area(0, 2, 10, 12), async () => { throw new Error("sieć"); }), /sieć/);
  assert.equal(areas.find(area(0, 2, 10, 12)), null);
});

test("widok zbyt gęsty po przesunięciu jest pytany w całości, a pamięć ma granicę", async () => {
  const dense = createParcelAreas({ maxInView: 99 }), first = service();
  await dense.load(area(0, 0, 10, 10), first.request);
  await dense.load(area(0, 1, 10, 11), first.request);
  assert.deepEqual(first.asked.at(-1), area(0, 1, 10, 11));
  const small = createParcelAreas({ maxRemembered: 150 }), second = service();
  await small.load(area(0, 0, 10, 10), second.request);
  await small.load(area(20, 20, 30, 30), second.request);
  assert.equal(small.find(area(1, 1, 2, 2)), null);
  assert.equal(small.find(area(20, 20, 30, 30)).length, 100);
});

test("brakujące części pokrywają resztę obszaru", () => {
  assert.deepEqual(missingParts(area(0, 0, 4, 4), area(0, 0, 4, 4)), []);
  assert.deepEqual(missingParts(area(0, 0, 4, 4), area(9, 9, 10, 10)), [area(0, 0, 4, 4)]);
  assert.equal(missingParts(area(0, 0, 4, 4), area(1, 1, 3, 3)).length, 4);
});
