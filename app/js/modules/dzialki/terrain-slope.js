import { loadPlanningProjection } from "./planning-projection.js";
import { fetchTerrainHeights, slopeColors, slopeGrid, SLOPE_LABEL } from "./terrain-data.js";

const MIN_ZOOM = 17;
const mercatorY = lat => Math.asinh(Math.tan(lat * Math.PI / 180));

function colorImage(document, bounds, size, grid, colors, project) {
  const scale = 400 / Math.max(size.x, size.y);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(size.x * scale));
  canvas.height = Math.max(1, Math.round(size.y * scale));
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  const west = bounds.getWest(), width = bounds.getEast() - west;
  const north = mercatorY(bounds.getNorth()), height = north - mercatorY(bounds.getSouth());
  for (let y = 0; y < canvas.height; y++) {
    const lat = Math.atan(Math.sinh(north - (y + 0.5) * height / canvas.height)) * 180 / Math.PI;
    for (let x = 0; x < canvas.width; x++) {
      const [e, n] = project([west + (x + 0.5) * width / canvas.width, lat]);
      const col = Math.round((e - grid.west) / grid.step);
      const row = Math.round((grid.top - n) / grid.step);
      if (row < 0 || row >= grid.rows || col < 0 || col >= grid.cols) continue;
      const offset = (row * grid.cols + col) * 4;
      pixels.data.set(colors.subarray(offset, offset + 4), (y * canvas.width + x) * 4);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
}

export function terrainSlope(map, L, document, status) {
  const pane = map.createPane("dzialki-slope-pane");
  pane.style.zIndex = "390";
  pane.style.pointerEvents = "none";
  let enabled = false, timeout, request, overlay, cache;

  function show(state, text) {
    status.dataset.state = state;
    status.textContent = text;
  }
  function clearOverlay() {
    if (overlay) map.removeLayer(overlay);
    overlay = null;
  }
  function schedule() {
    clearTimeout(timeout);
    request?.abort();
    if (!enabled) {
      clearOverlay();
      show("inactive", "");
    } else if (map.getZoom() < MIN_ZOOM) {
      clearOverlay();
      show("incomplete", "Przybliż mapę do poziomu " + MIN_ZOOM + ", aby zobaczyć nachylenie.");
    } else {
      show("loading", "Pobieranie wysokości terenu…");
      timeout = setTimeout(refresh, 300);
    }
  }
  async function refresh() {
    const controller = new AbortController();
    request = controller;
    const { signal } = controller;
    try {
      const project = await loadPlanningProjection(document, document.defaultView);
      signal.throwIfAborted();
      const bounds = map.getBounds(), size = map.getSize();
      const corners = [bounds.getNorthWest(), bounds.getNorthEast(), bounds.getSouthWest(), bounds.getSouthEast()]
        .map(({ lng, lat }) => project([lng, lat]));
      const grid = slopeGrid(corners);
      const key = [grid.west, grid.top, grid.cols, grid.rows, grid.step].join(":");
      const heights = cache?.key === key ? cache.heights : await fetchTerrainHeights(grid.points, { signal });
      signal.throwIfAborted();
      const raster = slopeColors(grid, heights);
      if (!raster.painted) throw new Error("GUGiK nie zwrócił wysokości dla tego widoku.");
      if (raster.painted === raster.total) cache = { key, heights };
      const source = colorImage(document, bounds, size, grid, raster.colors, project);
      clearOverlay();
      overlay = L.imageOverlay(source, bounds, { pane: "dzialki-slope-pane", className: "dzialki-slope-image",
        opacity: 0.62, interactive: false, alt: SLOPE_LABEL, attribution: "© GUGiK — dane wysokościowe NMT" });
      const partial = raster.painted < raster.total;
      overlay.once("load", () => {
        if (signal.aborted) return;
        const image = overlay.getElement();
        image.dataset.reportPlanningLayer = "slope";
        image.dataset.reportSlopeStep = String(grid.step);
        show(partial ? "incomplete" : "ready", "Odstęp punktów na mapie: " + grid.step + " m."
          + (partial ? " W części widoku brakuje danych." : ""));
      });
      overlay.addTo(map);
    } catch (error) {
      if (!signal.aborted) {
        clearOverlay();
        show("error", error.name === "TimeoutError"
          ? "Upłynął czas pobierania wysokości. Spróbuj ponownie." : "Dane wysokościowe są niedostępne dla tego widoku.");
      }
    }
  }
  map.on("moveend", schedule);
  return {
    select(value) { enabled = value; schedule(); },
    retry: schedule,
    cleanup() { map.off("moveend", schedule); enabled = false; schedule(); },
  };
}
