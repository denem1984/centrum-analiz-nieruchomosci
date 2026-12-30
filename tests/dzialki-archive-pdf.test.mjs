import { test } from "node:test";
import assert from "node:assert/strict";
import { createArchiveComparisonTiles } from "../app/js/modules/dzialki/archive-comparison-tiles.js";
import { captureReportMap } from "../app/js/modules/dzialki/report-snapshot.js";
import { reportMapLayers, reportMapLegends } from "../app/js/modules/dzialki/report-data.js";
import { getDzialkiState } from "../app/js/modules/dzialki/state.js";

const rect = { left: 0, top: 0, right: 100, bottom: 80, width: 100, height: 80 };

test("ukryta karta pobiera i raportuje kafelki obu lat bez klatek animacji", () => {
  const timers = new Map();
  let nextTimer = 0;
  let animationFrames = 0;
  const document = {
    hidden: true,
    defaultView: {
      requestAnimationFrame() { animationFrames += 1; },
      setTimeout(callback) { timers.set(++nextTimer, callback); return nextTimer; },
      clearTimeout(id) { timers.delete(id); },
    },
    createElement() {
      return {
        setAttribute() {},
        getBoundingClientRect: () => rect,
      };
    },
  };
  const loader = createArchiveComparisonTiles({ ownerDocument: document, getBoundingClientRect: () => rect });
  const createLayer = () => ({ on() {}, off() {}, fire() {}, getTileUrl: ({ x }) => "tile-" + x });
  const layers = [createLayer(), createLayer()];
  loader.add(layers[0], "left");
  loader.add(layers[1], "right");
  const completed = [];
  const tiles = layers.flatMap(layer => Array.from({ length: 3 }, (_, x) =>
    layer.createTile({ x, z: 16 }, (error, tile) => {
      assert.ifError(error);
      completed.push(tile);
    })));
  const update = () => {
    assert.equal(timers.size, 1, "Po zmianach jest tylko jedna zaplanowana aktualizacja");
    const [[id, callback]] = timers;
    timers.delete(id);
    callback();
  };
  loader.updateView(16, 0.6);
  update();
  const firstBatch = tiles.filter(tile => tile.src);
  assert.equal(firstBatch.length, 4);
  assert.equal(firstBatch.filter(tile => tiles.indexOf(tile) < 3).length, 2);
  firstBatch.forEach(tile => tile.onload());
  update();
  tiles.filter(tile => !firstBatch.includes(tile)).forEach(tile => tile.onload());
  update();
  assert.equal(completed.length, 6);
  assert.equal(animationFrames, 0);
  for (const layer of layers) assert.deepEqual(loader.getProgress(layer), { loaded: 3, pending: 0, failed: 0 });

  loader.updateView(16, 0.7);
  for (const layer of layers) loader.remove(layer);
  assert.equal(timers.size, 0);
});

test("obraz PDF przycina oba gotowe podkłady i zapisuje je przed animacją Leaflet", async () => {
  const draws = [];
  const lines = [];
  const context = {
    scale() {}, save() {}, restore() {}, beginPath() {}, clip() {},
    rect(...bounds) { this.clipBounds = bounds; },
    fillRect(...bounds) { lines.push([this.fillStyle, ...bounds]); },
    drawImage(tile) { draws.push([tile.side, this.globalAlpha, this.clipBounds]); },
  };
  function tile(side, loaded = true) {
    return {
      classList: { contains: name => loaded && name === "leaflet-tile-loaded" },
      dataset: {},
      getBoundingClientRect: () => rect,
      localName: "canvas",
      matches: () => true,
      style: { zIndex: "0", opacity: "0" },
      side,
    };
  }
  function pane(side, children) {
    const layer = {
      children, matches: () => false, querySelectorAll: () => children, classList: { contains: () => false },
      style: { opacity: "0.8" },
    };
    return {
      children: [layer], classList: { contains: () => false },
      dataset: { archiveSide: side }, style: { zIndex: "200" },
    };
  }
  const panes = [pane("left", [tile("left"), tile("pending", false)]), pane("right", [tile("right")])];
  const document = {
    defaultView: { getComputedStyle: node => node.style },
    createElement: () => ({ getContext: () => context, toDataURL: () => "data:image/png;base64,test" }),
  };
  const map = {
    ownerDocument: document, dataset: { archiveSplit: "0.63" }, style: { backgroundColor: "#e5edf0" },
    querySelector: () => null, querySelectorAll: () => panes, getBoundingClientRect: () => rect,
  };

  const snapshot = await captureReportMap(map, new AbortController().signal);
  assert.deepEqual(draws, [
    ["left", 0.8, [0, 0, 63, 80]], ["right", 0.8, [63, 0, 37, 80]],
  ]);
  assert.deepEqual(lines.slice(-2), [["#17364b", 61.5, 0, 3, 80], ["#fff", 62.5, 0, 1, 80]]);
  assert.deepEqual(snapshot.notices, []);
});

test("pozwolenia na budowę trafiają do PDF z usługi Działki, a przy jej awarii raport ich nie wymienia", async () => {
  for (const works of [true, false]) {
    const requested = [];
    let alpha = 0;
    const context = { scale() {}, save() {}, restore() {}, fillRect() {}, drawImage() { alpha = 255; },
      getImageData: () => ({ data: [0, 0, 0, alpha] }), canvas: { width: 1, height: 1 } };
    const tile = { getBoundingClientRect: () => rect, classList: { contains: name => name === "leaflet-tile-loaded" }, querySelectorAll: () => [],
      style: { opacity: "0", zIndex: "1" }, localName: "img", matches: selector => selector.includes("img"), src: "https://rejestr.example/kafelek.png",
      dataset: { reportPlanningLayer: "rwdz", reportSource: "https://dzialki.example/api/rwdz-map" } };
    const layer = { children: [tile], matches: () => false, querySelectorAll: () => [tile], classList: { contains: () => false }, style: { opacity: "0.8", zIndex: "1" } };
    const pane = { children: [layer], dataset: {}, style: { zIndex: "300" }, classList: { contains: () => false } };
    const document = {
      defaultView: { getComputedStyle: node => node.style }, location: { origin: "https://aplikacja.example" },
      createElement: name => name === "canvas" ? { getContext: () => context, toDataURL: () => "" }
        : { removeAttribute() {}, set src(url) { requested.push([url, this.crossOrigin]); queueMicrotask(() => works ? this.onload?.() : this.onerror?.()); } },
    };
    const map = { ownerDocument: document, dataset: {}, style: {}, querySelector: () => null, querySelectorAll: () => [pane], getBoundingClientRect: () => rect };
    const snapshot = await captureReportMap(map, new AbortController().signal);
    assert.deepEqual(requested, [["https://dzialki.example/api/rwdz-map", "anonymous"]]);
    const state = { ...getDzialkiState(), thematicLayers: { rwdz: true } };
    const listed = reportMapLayers(state, snapshot).includes("Pozwolenia na budowę (GUNB RWDZ)");
    const legends = reportMapLegends(state, "", snapshot.visiblePlanningLayers).map(({ label }) => label);
    assert.equal(listed, works);
    assert.deepEqual(legends, works ? ["Pozwolenia na budowę (GUNB RWDZ)"] : []);
    assert.equal(snapshot.notices.includes("Pozwolenia na budowę nie są widoczne na zapisanym obrazie."), !works);
    assert.ok(!snapshot.notices.some(text => text.includes("pominięte elementy")));
  }
});

test("przekroczony czas serwerów map nie usuwa z PDF rysunku przygotowanego w przeglądarce", async t => {
  t.mock.method(AbortSignal, "timeout", () => AbortSignal.abort(new Error("Za wolno.")));
  const previous = globalThis.XMLSerializer;
  globalThis.XMLSerializer = class { serializeToString() { return "<svg/>"; } };
  t.after(() => { globalThis.XMLSerializer = previous; });
  const drawn = [];
  const context = {
    scale() {}, save() {}, restore() {}, fillRect() {}, drawImage(image) { drawn.push(image.src); },
    getImageData: () => ({ data: [0, 0, 0, 255] }), canvas: { width: 1, height: 1 },
  };
  const shared = { getBoundingClientRect: () => rect, classList: { contains: name => name === "leaflet-tile-loaded" }, querySelectorAll: () => [], style: { opacity: "1", zIndex: "1" } };
  const tile = { ...shared, localName: "img", dataset: {}, matches: selector => selector.includes("img"), src: "https://mapy.example/kafelek.png" };
  const svg = { ...shared, localName: "svg", dataset: { reportPlanningLayer: "pogCancelled" }, querySelector: () => null,
    matches: selector => selector.includes("svg"), cloneNode: () => ({ removeAttribute() {}, setAttribute() {} }) };
  const pane = { children: [tile, svg], dataset: {}, style: { zIndex: "200" }, classList: { contains: () => false } };
  const document = {
    defaultView: { getComputedStyle: node => node.style }, location: { origin: "https://aplikacja.example" },
    createElement: name => name === "canvas" ? { getContext: () => context, toDataURL: () => "" }
      : { removeAttribute() {}, set src(url) { this.url = url; queueMicrotask(() => this.onload?.()); }, get src() { return this.url; } },
  };
  const map = { ownerDocument: document, dataset: {}, style: {}, querySelector: () => null, querySelectorAll: () => [pane], getBoundingClientRect: () => rect };

  const snapshot = await captureReportMap(map, new AbortController().signal);
  assert.ok(drawn.length && drawn.every(url => url.startsWith("data:image/svg+xml,")));
  assert.deepEqual(snapshot.visiblePlanningLayers, ["pogCancelled"]);
  assert.ok(snapshot.notices.some(text => text.includes("pominięte elementy mapy: 1")));
});
