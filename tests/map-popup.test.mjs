import test from "node:test";
import assert from "node:assert/strict";
import { mapPopupOptions, popupArea, popupOffset } from "../app/js/location/map-popup.js";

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
