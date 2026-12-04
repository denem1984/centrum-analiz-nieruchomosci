const CONCURRENT_REQUESTS = 4;
const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 1_500;

function visibleDistance(tile, bounds, split, side) {
  const left = side === "left" ? bounds.left : split;
  const right = side === "left" ? split : bounds.right;
  const rect = tile.getBoundingClientRect();
  if (rect.left >= right || rect.right <= left || rect.top >= bounds.bottom || rect.bottom <= bounds.top) return Infinity;
  return Math.hypot((rect.left + rect.right - left - right) / 2,
    (rect.top + rect.bottom - bounds.top - bounds.bottom) / 2);
}

export function createArchiveComparisonTiles(mapNode) {
  const { ownerDocument: document } = mapNode;
  const window = document.defaultView;
  const layers = new Map();
  let zoom, splitRatio;
  let updateTimer = null;

  function schedule() {
    // Keep the download queue moving when Edge suspends animation frames in a background tab.
    if (updateTimer === null) updateTimer = window.setTimeout(update, 0);
  }

  function release(entry, abort = false) {
    clearTimeout(entry.timer);
    entry.timer = null;
    entry.tile.onload = entry.tile.onerror = null;
    if (abort && entry.state === "loading") entry.tile.removeAttribute("src");
  }

  function start(entry) {
    entry.state = "loading";
    entry.attempt += 1;
    function finish(error) {
      release(entry, Boolean(error));
      if (!error) {
        entry.state = "loaded";
        entry.done(null, entry.tile);
      } else if (entry.attempt === 1) {
        entry.state = "waiting";
        entry.timer = setTimeout(() => {
          entry.state = "queued";
          schedule();
        }, RETRY_DELAY_MS);
      } else {
        entry.state = "failed";
        entry.done(error, entry.tile);
      }
      schedule();
    }
    entry.tile.onload = () => finish(null);
    entry.tile.onerror = () => finish(new Error("GUGiK nie zwrócił obrazu kafelka."));
    entry.timer = setTimeout(() => finish(new Error("Przekroczono czas odbioru kafelka GUGiK.")), REQUEST_TIMEOUT_MS);
    entry.tile.src = entry.url;
  }

  function update() {
    updateTimer = null;
    const bounds = mapNode.getBoundingClientRect();
    const split = bounds.left + bounds.width * splitRatio;
    const groups = [];
    for (const [layer, group] of layers) {
      const { side, tiles } = group;
      const progress = { loaded: 0, pending: 0, failed: 0 };
      const candidates = [];
      let active = 0;
      for (const entry of tiles.values()) {
        if (entry.zoom !== zoom) {
          if (entry.state === "loading" || entry.state === "waiting") {
            release(entry, true);
            entry.state = "queued";
            entry.attempt = 0;
          }
          continue;
        }
        if (entry.state === "loading") active += 1;
        const distance = visibleDistance(entry.tile, bounds, split, side);
        if (!Number.isFinite(distance)) continue;
        switch (entry.state) {
          case "loaded": progress.loaded += 1; break;
          case "failed": progress.failed += 1; break;
          default: progress.pending += 1;
        }
        if (entry.state === "queued") candidates.push({ entry, distance });
      }
      candidates.sort((a, b) => a.distance - b.distance);
      groups.push({ active, candidates });
      group.progress = progress;
      layer.fire("archiveprogress", progress);
    }
    let active = groups.reduce((sum, group) => sum + group.active, 0);
    while (active < CONCURRENT_REQUESTS) {
      const group = groups.filter(({ candidates }) => candidates.length).sort((a, b) => a.active - b.active)[0];
      if (!group) break;
      start(group.candidates.shift().entry);
      group.active += 1;
      active += 1;
    }
  }

  function add(layer, side) {
    const tiles = new Map();
    function unload({ tile }) {
      const entry = tiles.get(tile);
      if (!entry) return;
      release(entry, true);
      tiles.delete(tile);
      schedule();
    }
    layer.on("tileabort tileunload", unload);
    layer.createTile = function (coords, done) {
      const tile = document.createElement("img");
      tile.alt = "";
      tile.setAttribute("role", "presentation");
      tiles.set(tile, { tile, done, url: layer.getTileUrl(coords), zoom: coords.z, state: "queued", attempt: 0 });
      schedule();
      return tile;
    };
    layers.set(layer, { side, tiles, unload, progress: null });
  }

  function remove(layer) {
    const group = layers.get(layer);
    if (!group) return;
    const { tiles, unload } = group;
    layer.off("tileabort tileunload", unload);
    for (const entry of tiles.values()) release(entry, true);
    layers.delete(layer);
    if (layers.size === 0 && updateTimer !== null) {
      window.clearTimeout(updateTimer);
      updateTimer = null;
    }
  }

  function retry(layer) {
    const { side, tiles } = layers.get(layer);
    const bounds = mapNode.getBoundingClientRect();
    const split = bounds.left + bounds.width * splitRatio;
    for (const entry of tiles.values()) {
      if (entry.state !== "failed" || entry.zoom !== zoom || !Number.isFinite(visibleDistance(entry.tile, bounds, split, side))) continue;
      entry.state = "queued";
      entry.attempt = 0;
    }
    schedule();
  }

  return {
    add, remove, retry,
    updateView(currentZoom, ratio) {
      zoom = Math.round(currentZoom);
      splitRatio = ratio;
      schedule();
    },
    getProgress: layer => layers.get(layer)?.progress,
  };
}
