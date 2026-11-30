import test from "node:test";
import assert from "node:assert/strict";
import { enablePreciseMapZoom } from "../app/js/location/map-zoom.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { FakeMap } from "./helpers/fake-leaflet.mjs";

function setup() {
  const { document, window } = createFakeDom();
  document.defaultView = window;
  const frames = new Map();
  let nextFrame = 0;
  window.requestAnimationFrame = (callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  const container = document.createElement("div");
  const map = new FakeMap(container, {});
  map.getMinZoom = () => 0;
  map.getMaxZoom = () => 22;
  map.mouseEventToContainerPoint = ({ clientX, clientY }) => [clientX, clientY];
  map.setZoom(12);
  const zooms = [];
  map.setZoomAround = (anchor, zoom, options) => {
    zooms.push({ anchor, zoom: Number(zoom.toFixed(1)), options });
    map.setZoom(zoom);
  };
  enablePreciseMapZoom(map);
  let time = 0;
  function wheel(properties) {
    return container.dispatch("wheel", {
      shiftKey: true, deltaY: -100, deltaX: 0, deltaMode: 0, clientX: 212, clientY: 167,
      timeStamp: time += 10,
      stopImmediatePropagation() { this.stopped = true; },
      ...properties,
    });
  }
  function flush() {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback();
  }
  return { map, wheel, flush, zooms, frames };
}

test("Shift przechwytuje tylko precyzyjny zoom, z dokładnym krokiem i punktem kursora", () => {
  const { wheel, flush, zooms } = setup();
  assert.equal(wheel({ shiftKey: false }).defaultPrevented, false);
  assert.equal(wheel({ ctrlKey: true }).defaultPrevented, false);
  assert.equal(wheel({ target: { closest: () => true } }).defaultPrevented, false);
  const fine = wheel();
  assert.equal(fine.defaultPrevented, true);
  assert.equal(fine.stopped, true);
  flush();
  wheel({ deltaY: 100, clientX: 200 });
  flush();
  assert.deepEqual(zooms, [
    { anchor: [212, 167], zoom: 12.1, options: { animate: false } },
    { anchor: [200, 167], zoom: 12, options: { animate: false } },
  ]);
});

test("drobne delty sumują się, gesty wygasają, a szybka rolka nie przeskakuje zakresu", () => {
  const { map, wheel, flush, zooms, frames } = setup();
  wheel({ deltaY: -20 });
  flush();
  assert.equal(zooms.length, 0);
  wheel({ deltaY: -20, timeStamp: 200 });
  flush();
  assert.equal(zooms.length, 0, "zapomniany ułamek ruchu nie przechodzi na kolejny gest");
  wheel({ deltaY: -40, timeStamp: 216 });
  flush();
  assert.equal(zooms.at(-1).zoom, 12.1);
  wheel({ deltaY: 0, deltaX: 3, deltaMode: 1, timeStamp: 400 });
  flush();
  assert.equal(zooms.at(-1).zoom, 12);
  wheel({ deltaY: -800, timeStamp: 600 });
  wheel({ deltaY: -800, timeStamp: 605 });
  assert.equal(frames.size, 1);
  flush();
  assert.equal(zooms.at(-1).zoom, 12.3);
  map.setZoom(21.9);
  wheel({ deltaY: -700, timeStamp: 800 });
  flush();
  assert.equal(zooms.at(-1).zoom, 22);
  const count = zooms.length;
  wheel({ timeStamp: 830 });
  flush();
  assert.equal(zooms.length, count, "osiągnięcie maksymalnego zoomu nie przesuwa środka");
  map.setZoom(0.1);
  wheel({ deltaY: 700, timeStamp: 1000 });
  flush();
  assert.equal(zooms.at(-1).zoom, 0);
});

test("zwykłe przewijanie i demontaż widoku anulują oczekujący precyzyjny zoom", () => {
  const { map, wheel, flush, zooms } = setup();
  wheel();
  const normal = wheel({ shiftKey: false });
  assert.equal(normal.defaultPrevented, false);
  flush();
  assert.equal(zooms.length, 0);
  wheel();
  map.remove();
  flush();
  assert.equal(zooms.length, 0);
  assert.equal(wheel().defaultPrevented, false);
});
