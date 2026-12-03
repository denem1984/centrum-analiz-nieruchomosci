export const MAP_ZOOM_STEP = 0.1;

export const MAP_ZOOM_OPTIONS = Object.freeze({
  minZoom: 0,
  maxZoom: 22,
  zoomSnap: MAP_ZOOM_STEP,
  scrollWheelZoom: true,
  // A new wheel step must be able to interrupt the current view immediately.
  zoomAnimation: false,
});

const DELTA_PER_STEP = [100, 3, 1]; // Pixel, line, and page wheel events.
const MAX_STEPS_PER_FRAME = 3;
const GESTURE_GAP_MS = 160;

export function enablePreciseMapZoom(map) {
  const container = map.getContainer();
  const window = container.ownerDocument.defaultView;
  let frame = null;
  let movement = 0;
  let lastWheel = -Infinity;
  let anchor;

  function cancelPendingZoom() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    movement = 0;
    lastWheel = -Infinity;
  }

  function applyZoom() {
    frame = null;
    const steps = Math.sign(movement) * Math.round(Math.abs(movement));
    if (!steps) return;
    movement -= steps;
    const current = map.getZoom();
    const next = (Math.round(current / MAP_ZOOM_STEP) + steps) * MAP_ZOOM_STEP;
    const zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), next));
    if (Math.abs(zoom - current) > 1e-8) map.setZoomAround(anchor, zoom, { animate: false });
  }

  function onWheel(event) {
    if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
      cancelPendingZoom();
      return;
    }
    const unitsPerStep = DELTA_PER_STEP[event.deltaMode] ?? DELTA_PER_STEP[0];
    // Some platforms deliver shifted wheel motion as a horizontal delta.
    const delta = event.deltaY || event.deltaX;
    if (!Number.isFinite(delta) || !delta || event.target?.closest?.(".leaflet-control, .leaflet-popup")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.timeStamp - lastWheel > GESTURE_GAP_MS) movement = 0;
    lastWheel = event.timeStamp;
    const scaled = movement - delta / unitsPerStep;
    movement = Math.max(-MAX_STEPS_PER_FRAME, Math.min(MAX_STEPS_PER_FRAME, scaled));
    anchor = map.mouseEventToContainerPoint(event);
    frame ??= window.requestAnimationFrame(applyZoom);
  }

  container.addEventListener("wheel", onWheel, { capture: true, passive: false });
  map.on("unload", () => {
    cancelPendingZoom();
    container.removeEventListener("wheel", onWheel, true);
  });
}
