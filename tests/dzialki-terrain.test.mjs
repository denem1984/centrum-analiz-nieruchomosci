import assert from "node:assert/strict";
import test from "node:test";
import { fetchTerrainHeights, heightListUrl, parseHeightList, profileSamples, SLOPE_CLASSES, slopeColors, slopeGrid } from "../app/js/modules/dzialki/terrain-data.js";
import { pointDistance } from "../app/js/modules/dzialki/map-tools.js";
import { getDzialkiState } from "../app/js/modules/dzialki/state.js";
import { reportMapLayers, reportMapLegends } from "../app/js/modules/dzialki/report-data.js";

test("NMT pobiera punkty w porządku północ–wschód i zachowuje kolejność na wykresie", () => {
  const points = [[595532.16, 658011.42], [595520, 658020], [595510, 658030]];
  assert.equal(heightListUrl(points), "https://services.gugik.gov.pl/nmt/?request=GetHByPointList&list=658011+595532%2C658020+595520%2C658030+595510");
  assert.deepEqual(parseHeightList("658020 595520 0.0,658011 595532 106.12", points), [106.12, null, null]);
  assert.throws(() => heightListUrl([[NaN, 658011]]));
  assert.throws(() => parseHeightList("<html>Błąd</html>", points));
});

test("NMT ponawia pustą odpowiedź, dzieli siatkę na partie i odtwarza duplikaty", async () => {
  const points = Array.from({ length: 330 }, (_, i) => [595000 + i, 658000]);
  points.push(points[0]);
  let requests = 0;
  const results = await fetchTerrainHeights(points, {
    fetchImpl: async (url) => {
      requests++;
      const batch = new URL(url).searchParams.get("list").split(",");
      assert.ok(batch.length <= 320);
      return new Response(batch.map(point => point + (requests === 1 ? " 0.0" : " 105.5")).join(","));
    },
  });
  assert.equal(requests, 3);
  assert.deepEqual(results, points.map(() => 105.5));
});

test("Zero jest zachowane przy dwóch bliskich odczytach nizinnych, a nie przy luce", () => {
  const points = [[595000, 658000], [595002, 658000], [595004, 658000], [595030, 658000], [595031, 658000]];
  const response = "658000 595031 30,658000 595030 0,658000 595004 0.5,658000 595002 0.15,658000 595000 0.0";
  assert.deepEqual(parseHeightList(response, points), [0, 0.15, 0.5, null, 30]);
  assert.deepEqual(parseHeightList("658000 595000 0,658000 595002 0.2", [points[0], points[1], points[1]]), [null, 0.2, 0.2]);
  assert.deepEqual(parseHeightList(response + ",658001 595000 40", [points[0], points[1], points[2], [595000, 658001]]),
    [null, 0.15, 0.5, 40]);
});

test("NMT rozpoznaje zero także wtedy, gdy sąsiednie odczyty trafiły do następnego żądania", async () => {
  const points = [[595000, 658000], ...Array.from({ length: 319 }, (_, i) => [700000 + i, 658000]),
    [595001, 658000], [595003, 658000], [595000, 658000]];
  let requests = 0;
  const heights = await fetchTerrainHeights(points, {
    fetchImpl: async (url) => {
      requests++;
      const list = new URL(url).searchParams.get("list").split(",");
      const result = list.map((point) => point + (point.endsWith("595001") ? " 0.1" : point.endsWith("595003") ? " 0.5" : " 0"));
      return new Response(result.join(","));
    },
  });
  assert.equal(requests, 3);
  assert.deepEqual(heights.slice(0, 3), [0, null, null]);
  assert.deepEqual(heights.slice(-3), [0.1, 0.5, 0]);
});

test("Profil zachowuje wierzchołki i łączną odległość", () => {
  const vertices = [{ lat: 53.77, lng: 20.43 }, { lat: 53.77, lng: 20.431 }, { lat: 53.7704, lng: 20.431 }];
  const length = pointDistance(vertices[0], vertices[1]) + pointDistance(vertices[1], vertices[2]);
  const samples = profileSamples(vertices);
  assert.ok(samples.some(({ lat, lng }) => lat === vertices[1].lat && lng === vertices[1].lng));
  assert.ok(Math.abs(samples.at(-1).distance - length) < 1e-8);
  assert.ok(samples.every((sample, index) => !index || sample.distance > samples[index - 1].distance));
  assert.throws(() => profileSamples([vertices[0], vertices[0]]), /2 m/);
});

test("Siatka klasyfikuje spadek w procentach i zostawia lukę przy braku próbki", () => {
  const grid = slopeGrid([[595000, 658000], [595099, 658090]]);
  const heights = grid.points.map(([east]) => 100 + (east - grid.west) * 0.15);
  const center = 3 * grid.cols + 3;
  const raster = slopeColors(grid, heights);
  assert.equal(raster.painted, raster.total);
  assert.deepEqual([...raster.colors.slice(center * 4, center * 4 + 4)], [...SLOPE_CLASSES[3].rgb, 255]);
  heights[center + 1] = null;
  const partial = slopeColors(grid, heights);
  assert.equal(partial.colors[center * 4 + 3], 0);
  assert.ok(partial.painted < raster.total);
});

test("Raport rozróżnia włączone nachylenie od nachylenia widocznego na zapisanej mapie", () => {
  const state = { ...getDzialkiState(), terrainSlope: true };
  assert.ok(reportMapLayers(state).includes("Nachylenie terenu (%)"));
  assert.deepEqual(reportMapLegends(state, "", [], 4), []);
  const [legend] = reportMapLegends(state, "", ["slope"], 4);
  assert.equal(legend.rows.length, 6);
  assert.deepEqual(legend.rows[0], ["#2d7abf", "0–<2%"]);
  assert.match(legend.notes[0], /odstęp punktów siatki wynosi 4 m/i);
  assert.match(legend.notes[1], /rozdzielczość mapy nachylenia.*NMT/i);
  assert.equal(reportMapLegends(state, "", ["slope"])[0].notes.length, 1);
});
