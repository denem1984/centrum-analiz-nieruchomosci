import { attachTileRetry } from "./tile-retry.js";
import { countVisibleKiegTiles } from "./egib-layers.js";

// Tyle błędów bez ani jednego obrazu oznacza, że serwer nie działa. Krótka przerwa mieści się w pierwszych sekundach.
const SILENT_SERVER_ERRORS = 4;
const SILENT_SERVER_MS = 8000;

function tilesAreTransparent(tiles, document) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext?.("2d", { willReadFrequently: true });
  if (!context) return false;
  return tiles.every(({ image, rect, bounds }) => {
    const { naturalWidth, naturalHeight } = image;
    const scaleX = rect ? naturalWidth / rect.width : 1;
    const scaleY = rect ? naturalHeight / rect.height : 1;
    const left = rect ? Math.max(0, Math.floor((bounds.left - rect.left) * scaleX)) : 0;
    const top = rect ? Math.max(0, Math.floor((bounds.top - rect.top) * scaleY)) : 0;
    const right = rect ? Math.min(naturalWidth, Math.ceil((bounds.right - rect.left) * scaleX)) : naturalWidth;
    const bottom = rect ? Math.min(naturalHeight, Math.ceil((bounds.bottom - rect.top) * scaleY)) : naturalHeight;
    const width = right - left, height = bottom - top;
    if (width <= 0 || height <= 0) return true;
    canvas.width = width;
    canvas.height = height;
    try {
      context.drawImage(image, left, top, width, height, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index] !== 0) return false;
      }
      return true;
    } catch {
      return false; // A tile that cannot be inspected is not evidence of an empty view.
    }
  });
}

function reloadTileWithoutCors({ tile, coords }, layer) {
  tile.removeAttribute("src");
  tile.removeAttribute("crossorigin");
  tile.src = layer.getTileUrl(coords);
}

export function mountRasterMonitor(map, layer, status, retryButton, options = {}) {
  const setTimer = options.setTimeoutFn ?? setTimeout, clearTimer = options.clearTimeoutFn ?? clearTimeout;
  const now = options.nowFn ?? Date.now;
  let timer = null, started = now(), disposed = false, controller = null, errors = 0, silent = false;
  const clear = () => { if (timer !== null) clearTimer(timer); timer = null; };
  function update() {
    clear();
    if (disposed || !map.hasLayer(layer)) return;
    const tiles = [];
    const stats = countVisibleKiegTiles([layer], map, options.emptyMessage
      ? (image, rect, bounds) => tiles.push({ image, rect, bounds })
      : undefined);
    const complete = stats.total > 0 && stats.missing === 0;
    const elapsed = now() - started;
    silent = Boolean(options.stopWhenSilent) && stats.loaded === 0 && errors >= SILENT_SERVER_ERRORS && elapsed >= SILENT_SERVER_MS;
    const exhausted = silent || elapsed >= 40000;
    status.dataset.state = complete ? "complete" : exhausted ? "incomplete" : "loading";
    status.dataset.loaded = String(stats.loaded);
    status.dataset.total = String(stats.total);
    const message = (complete ? "Kafelki wczytane: " : exhausted ? "Niepełne wczytanie: " : "Wczytywanie: ") + stats.loaded + "/" + stats.total;
    const empty = options.emptyMessage && complete && tilesAreTransparent(tiles, status.ownerDocument);
    const source = options.sourceLabel ? options.sourceLabel + " · " : "";
    const text = source + (empty ? message + ". " + options.emptyMessage : message);
    if (status.textContent !== text) status.textContent = text;
    retryButton.hidden = complete || !exhausted;
    if (!complete && !exhausted) timer = setTimer(() => {
      timer = null;
      controller?.retryIncompleteVisible();
      update();
    }, Math.min(3000,Math.max(0,40000 - elapsed)));
  }
  const start = (event) => { if (event.tile?.dataset) event.tile.dataset.thematicPending = "true"; };
  const finish = (event) => { if (event.tile?.dataset) event.tile.dataset.thematicPending = "false"; update(); };
  const fail = (event) => { errors += 1; finish(event); };
  const restart = () => { started = now(); errors = 0; silent = false; };
  const reset = () => { restart(); update(); };
  layer.on("tileloadstart",start);
  layer.on("tileerror",fail);
  for (const name of ["tileload","tileunload"]) layer.on(name,finish);
  controller = attachTileRetry(layer, {
    setTimeoutImpl:setTimer,clearTimeoutImpl:clearTimer,
    retryTile: options.emptyMessage ? reloadTileWithoutCors : undefined,
    isVisible:(event) => !silent && map.hasLayer(layer) && event.tile?.dataset?.thematicPending !== "true",
  });
  map.on("moveend",reset);
  map.on("zoomend",reset);
  map.addLayer(layer);
  update();
  return {
    retry() { restart(); if (!controller.retryVisible()) layer.redraw(); update(); },
    cleanup() {
      if (disposed) return;
      disposed = true;
      clear(); controller.cancel();
      layer.off("tileloadstart",start);
      layer.off("tileerror",fail);
      for (const name of ["tileload","tileunload"]) layer.off(name,finish);
      map.off("moveend",reset); map.off("zoomend",reset);
      if (map.hasLayer(layer)) map.removeLayer(layer);
    },
  };
}
