import test from "node:test";
import assert from "node:assert/strict";
import { fitOpenMapPopup, mapPopupOptions, popupArea, popupOffset } from "../app/js/location/map-popup.js";

test("popup ma margines od mapy i widocznej części okna", () => {
  const rect = { left: 10, top: -30, right: 315, bottom: 610 };
  const area = popupArea(rect, 320, 568);
  assert.deepEqual(area, { left: 18, top: 8, right: 307, bottom: 560 });
  assert.deepEqual(popupOffset({ left: -40, top: -50, right: 180, bottom: 330 }, area), [58, 58]);
  assert.deepEqual(popupOffset({ left: 260, top: 300, right: 440, bottom: 650 }, area), [-133, -90]);
});

test("rozmiar małej mapy ogranicza popup również w atrapach DOM", () => {
  const element = { ownerDocument: { defaultView: { innerWidth: 320, innerHeight: 160 } },
    getBoundingClientRect: () => ({ left: 0, top: 10, right: 320, bottom: 135 }) };
  const map = { getContainer: () => element, getSize: () => ({ x: 320, y: 125 }) };
  assert.deepEqual(mapPopupOptions(map), {
    className: "analysis-map-popup", autoPan: false, minWidth: 0, maxWidth: 240, maxHeight: 55,
  });
});

test("ręczny rozmiar wymusza szerokość i nadal mieści się w widocznym obszarze", () => {
  const size = { width: 820, height: 610 };
  const element = { ownerDocument: { defaultView: { innerWidth: 1200, innerHeight: 900 } },
    getBoundingClientRect: () => ({ left: 110, top: 90, right: 930, bottom: 700 }) };
  const map = { getContainer: () => element, getSize: () => ({ x: 820, y: 610 }) };
  const fitted = mapPopupOptions(map, size);
  assert.deepEqual([fitted.minWidth, fitted.maxWidth, fitted.maxHeight], [740, 740, 540]);
  const reduced = mapPopupOptions(map, { width: 100, height: 50 });
  assert.deepEqual([reduced.minWidth, reduced.maxHeight], [240, 140]);
  assert.deepEqual([mapPopupOptions(map).minWidth, mapPopupOptions(map).maxWidth], [0, 380]);
});

test("popup przejmuje fokus, przewija tylko treść, pasuje po aktualizacji i oddaje fokus", async () => {
  const mapEvents = new Map(), domEvents = new Map(), popupEvents = new Map();
  const bounds = { top: 10, left: 10, right: 310, bottom: 160 };
  let nodeBounds = bounds;
  const origin = { isConnected: true, getBoundingClientRect: () => bounds, focus: () => { document.activeElement = origin; } };
  const document = {
    activeElement: origin,
    defaultView: { innerWidth: 350, innerHeight: 180, addEventListener() {}, removeEventListener() {} },
    addEventListener: (key, fn) => domEvents.set(key, fn),
    removeEventListener: (key) => domEvents.delete(key),
  };
  const body = {
    tabIndex: -1, scrollTop: 0, scrollHeight: 500, clientHeight: 50, style: {},
    classList: { contains: name => name === "leaflet-popup-content" },
    addEventListener() {}, removeEventListener() {}, setAttribute() {},
    focus() { document.activeElement = body; },
  };
  const node = {
    style: {},
    contains: target => target === body,
    getBoundingClientRect: () => nodeBounds,
    querySelector: selector => selector === ".leaflet-popup-content" ? body
      : { getBoundingClientRect: () => bounds, setAttribute() {} },
  };
  const container = { ownerDocument: document, getRootNode: () => document, getBoundingClientRect: () => bounds };
  const map = {
    getContainer: () => container,
    getSize: () => ({ x: 300, y: 150 }),
    on: (key, fn) => mapEvents.set(key, fn),
    closePopup: popup => mapEvents.get("popupclose")({ popup }),
  };
  const popup = {
    options: mapPopupOptions(map), getElement: () => node,
    on: (key, fn) => popupEvents.set(key, fn),
    off: key => popupEvents.delete(key),
  };

  fitOpenMapPopup(map);
  mapEvents.get("popupopen")({ popup });
  assert.equal(document.activeElement, body);
  assert.equal(body.tabIndex, 0);
  assert.equal(body.style.maxHeight, "80px");

  popupEvents.get("contentupdate")();
  nodeBounds = { ...bounds, top: -20 };
  await Promise.resolve();
  assert.equal(node.style.translate, "8px 38px");

  const key = name => domEvents.get("keydown")({
    key: name, composedPath: () => [body, node],
    preventDefault() {}, stopPropagation() {},
  });
  key("PageDown");
  assert.equal(body.scrollTop, 50);
  key("End");
  assert.equal(body.scrollTop, 500);
  key("Escape");
  assert.equal(document.activeElement, origin);
  assert.equal(domEvents.has("keydown"), false);
  assert.equal(popupEvents.has("contentupdate"), false);
});
