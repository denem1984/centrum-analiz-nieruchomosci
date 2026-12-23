import test from "node:test";
import assert from "node:assert/strict";
import { plotSize as measure } from "../app/js/modules/rcn/plot-size.js";
import { rcnTransactionHeaders, rcnTransactionRows, selectRcnRates } from "../app/js/modules/rcn/rates.js";

// Obrys w metrach obrócony o podany kąt i przeliczony na stopnie w okolicy 52° N.
const phi = 52 * Math.PI / 180;
const perLng = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi), perLat = 111132.954 - 559.822 * Math.cos(2 * phi);
const ring = (points, angle = 0) => [...points, points[0]].map(([x, y]) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [19 + (x * c - y * s) / perLng, 52 + (x * s + y * c) / perLat];
});
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const one = (points, angle) => ({ parcel_count: 1, geometry: { type: "Polygon", coordinates: [ring(points, angle)] } });
const many = (count, ...parcels) => ({ parcel_count: count, geometry: { type: "MultiPolygon", coordinates: parcels.map(points => [ring(points, 0.4)]) } });
const plotSize = row => {
  const size = measure(row);
  return size && { ...size, text: size.text.replaceAll("\u00a0", " ") };
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.05, actual + " ≠ " + expected);

test("wymiary działki nie zależą od jej obrotu ani kierunku obrysu", () => {
  for (const angle of [0, 0.3, 1.2, 2.5]) for (const points of [box(0, 0, 48, 22), box(0, 0, 48, 22).reverse()]) {
    const size = plotSize(one(points, angle));
    near(size.width, 22);
    near(size.length, 48);
    assert.equal(size.text, "22 × 48 m");
  }
  assert.equal(plotSize(one(box(0, 0, 4.5, 60), 0.7)).text, "4,5 × 60 m");
});

test("wymiar nie rozrywa się przy zawijaniu wiersza", () => {
  assert.equal(measure(one(box(0, 0, 48, 22))).text, "22\u00a0×\u00a048\u00a0m");
});

test("działka nieregularna jest oznaczona i nie dostaje liczb do porównań", () => {
  const angular = [[0, 0], [60, 0], [60, 10], [10, 10], [10, 60], [0, 60]];
  const size = plotSize(one(angular, 0.2));
  assert.match(size.text, /^\d+ × \d+ m \(nieregularna\)$/);
  assert.deepEqual([size.width, size.length], [null, null]);
  const courtyard = one(box(0, 0, 50, 50));
  courtyard.geometry.coordinates.push(ring(box(5, 5, 40, 40)));
  assert.match(plotSize(courtyard).text, /nieregularna/);
});

test("przylegające działki mają wspólny wymiar, a rozrzucone są wymienione od największej", () => {
  const strips = plotSize(many(3, box(0, 0, 10, 53), box(10, 0, 10, 53), box(20, 0, 10, 51)));
  assert.equal(strips.text, "razem 30 × 53 m");
  near(strips.width, 30);
  const apart = plotSize(many(4, box(0, 0, 12, 30), box(300, 0, 20, 40), box(0, 400, 15, 30), box(500, 500, 11, 30)));
  assert.equal(apart.text, "20 × 40 m, 15 × 30 m, 12 × 30 m i jeszcze 1");
  assert.equal(apart.width, null);
});

test("bez obrysów wszystkich działek nie ma wymiarów", () => {
  assert.equal(plotSize(many(3, box(0, 0, 10, 53), box(10, 0, 10, 53))), null);
  for (const geometry of [null, undefined, { type: "Point", coordinates: [19, 52] }]) assert.equal(plotSize({ parcel_count: 1, geometry }), null);
  assert.equal(plotSize(one([[0, 0], [0, 0], [0, 0]])), null);
});

test("Excel ma opis wymiarów oraz szerokość i długość jako liczby", () => {
  const record = { rate_class: "confirmed", comparable_rate: 100 };
  const analysis = selectRcnRates([{ ...record, plot: plotSize(one(box(0, 0, 22, 48), 0.5)) }, record]);
  const headers = rcnTransactionHeaders(analysis), rows = rcnTransactionRows(analysis);
  const cells = row => ["Wymiary działki", "Szerokość działki (m)", "Długość działki (m)"].map(name => row[headers.indexOf(name)]);
  assert.equal(headers.length, rows[0].length);
  assert.deepEqual(rows.map(cells), [["22 × 48 m", 22, 48], ["", null, null]]);
});
