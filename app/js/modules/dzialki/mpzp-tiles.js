import { communesAt, municipalService, registeredMapUrl } from "./mpzp-municipal.js";
import { citySource } from "./mpzp-local-sources.js";
import { planningRequest } from "./planning-services.js";

// Usługa krajowa rysuje skan planu nawet kilkanaście sekund.
const NATIONAL_TIMEOUT_MS = 25000;
// Ustalenie gmin trwa zwykle 0,1 s. Gdy się przeciąga, usługa krajowa jest pytana bez czekania na nie.
const COMMUNES_PATIENCE_MS = 1000;
// Rysunek miasta przychodzi zwykle w 0,2–3 s. Dopiero dłuższe milczenie albo błąd uruchamia pytanie do usługi krajowej.
const CITY_PATIENCE_MS = 3000;
// Serwer gminy potrafi zwrócić błąd dla jednej granicy obszaru, a obszar o 1% większy narysować poprawnie.
const MARGIN = 0.01;

export function grownBox([xmin, ymin, xmax, ymax], margin) {
  const dx = (xmax - xmin) * margin, dy = (ymax - ymin) * margin;
  return [xmin - dx, ymin - dy, xmax + dx, ymax + dy];
}

// Odmowa (błąd 4xx, także przekazany przez usługę Działki) kończy pytanie. Ponawiany jest tylko błąd samego rysowania.
export function drawingFailed(status, text) {
  return status >= 500 && !/HTTP 4\d\d/.test(text);
}

// Compose in the tile's original EPSG:3857 extent, including every intersecting commune.
export function installMpzpTileFallback(layer, { document, fetchImpl }) {
  const catalogs = new Map();
  function catalog(code) {
    if (!catalogs.has(code)) {
      if (catalogs.size >= 64) catalogs.delete(catalogs.keys().next().value);
      const task = municipalService(code, (url, format) => planningRequest(url, { fetchImpl, format }))
        .catch(error => {
          if (catalogs.get(code) === task) catalogs.delete(code);
          throw error;
        });
      catalogs.set(code, task);
    }
    return catalogs.get(code);
  }

  layer.createTile = function(coords, done) {
    const tile = document.createElement("canvas");
    const size = layer.options.tileSize;
    tile.width = tile.height = size;
    const context = tile.getContext("2d", { willReadFrequently: true });
    const nationalUrl = new URL(layer.getTileUrl(coords));
    const box = nationalUrl.searchParams.get("bbox").split(",").map(Number);
    const [xmin, ymin, xmax, ymax] = box;
    const degrees = 180 / Math.PI;
    const lat = y => Math.atan(Math.sinh(y / 6378137)) * degrees;
    const geoBox = [xmin / 6378137 * degrees, lat(ymin), xmax / 6378137 * degrees, lat(ymax)];
    let active;
    Object.defineProperties(tile, {
      complete: { get: () => tile.dataset.tileState === "loaded" },
      naturalWidth: { get: () => tile.complete ? size : 0 }, naturalHeight: { get: () => tile.complete ? size : 0 },
    });
    async function draw(url, signal, { geographic = false, timeout = 12000, margin = 0, target = context } = {}) {
      const response = await fetchImpl(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) });
      if (!response.ok) {
        const again = drawingFailed(response.status, await response.text());
        throw Object.assign(new Error("Błąd usługi rysunku MPZP."), { again });
      }
      const bitmap = await createImageBitmap(await response.blob()).catch(() => {
        throw Object.assign(new Error("Usługa rysunku MPZP nie zwróciła obrazu."), { again: true });
      });
      try {
        signal.throwIfAborted();
        if (bitmap.width !== size || bitmap.height !== size) throw new Error("Nieprawidłowy rozmiar kafelka MPZP.");
        let source = bitmap;
        if (margin) {
          source = document.createElement("canvas");
          source.width = source.height = size;
          const inner = size / (1 + 2 * margin), edge = inner * margin;
          source.getContext("2d").drawImage(bitmap, edge, edge, inner, inner, 0, 0, size, size);
        }
        if (geographic) {
          // Each destination scanline has uniform Mercator spacing; the WMS image has uniform latitude spacing.
          const row = i => (geoBox[3] - lat(ymax - i / size * (ymax - ymin))) * size / (geoBox[3] - geoBox[1]);
          let top = 0;
          for (let i = 0; i < size; i++) {
            const bottom = row(i + 1);
            target.drawImage(source, 0, top, size, bottom - top, 0, i, size, 1);
            top = bottom;
          }
        } else target.drawImage(source, 0, 0);
      } finally { bitmap.close(); }
    }
    const drawCommunes = (codes, signal, target = context) => Promise.allSettled(codes.map(async code => {
      const service = await catalog(code);
      signal.throwIfAborted();
      if (!service?.layers.length) return false;
      const geographic = service.crs === "EPSG:4326";
      const ask = margin => draw(registeredMapUrl(service, nationalUrl, grownBox(geographic ? geoBox : box, margin)), signal, { geographic, margin, target });
      await ask(0).catch(error => {
        signal.throwIfAborted();
        if (!error.again) throw error;
        return ask(MARGIN);
      });
      return true;
    }));
    const nationalPixels = () => new Uint32Array(context.getImageData(0, 0, size, size).data.buffer);
    function describe(codes, sources, national, nationalMarks) {
      const municipal = sources.some(s => s.status === "fulfilled" && s.value);
      if (municipal) tile.dataset.mpzpSource = nationalMarks ? "KIMPZP + WMS gminny" : "WMS gminny";
      const missing = codes.filter((_, i) => sources[i].status === "rejected" || (!national && !sources[i].value));
      tile.dataset.mpzpIssue = missing.length ? "WMS gminny (TERYT: " + missing.join(", ") + ")" : "";
      if (!national && !municipal) throw new Error("Brak dostępnej usługi rysunku MPZP.");
      tile.dataset.mpzpPartial = String(missing.length > 0);
    }
    // Miasto z kompletnym rysunkiem jest pytane pierwsze, a usługa krajowa zostaje w rezerwie.
    async function renderCities(codes, signal) {
      const stop = new AbortController(), both = AbortSignal.any([signal, stop.signal]);
      const own = document.createElement("canvas");
      own.width = own.height = size;
      let askNational;
      const silence = new Promise(resolve => { askNational = resolve; });
      const timer = setTimeout(askNational, CITY_PATIENCE_MS);
      const drawn = drawCommunes(codes, both, own.getContext("2d"));
      const city = drawn.then(sources => {
        if (sources.every(s => s.value)) return "city";
        askNational();
        throw new Error("Miasto nie podało rysunku MPZP.");
      });
      const reserve = silence.then(() => draw(nationalUrl.href, both, { timeout: NATIONAL_TIMEOUT_MS })).then(() => "national");
      try {
        const first = await Promise.any([city, reserve]).catch(() => "none");
        signal.throwIfAborted();
        const national = first === "national";
        if (national) {
          tile.dataset.mpzpSource = "KIMPZP";
          if (!nationalPixels().includes(0)) return;
        }
        const nationalMarks = national && nationalPixels().some(pixel => pixel !== 0);
        const sources = await drawn;
        signal.throwIfAborted();
        context.globalCompositeOperation = "destination-over";
        context.drawImage(own, 0, 0);
        describe(codes, sources, national, nationalMarks);
      } finally {
        clearTimeout(timer);
        stop.abort();
      }
    }
    async function render(signal) {
      let national = false;
      let nationalMarks = false;
      context.clearRect(0, 0, size, size);
      context.globalCompositeOperation = "source-over";
      tile.dataset.mpzpSource = "";
      const communes = coords.z < 13 ? null
        : communesAt({ xmin, ymin, xmax, ymax }, 3857, url => planningRequest(url, { fetchImpl, signal }));
      if (communes) {
        let timer;
        const known = await Promise.race([communes.catch(() => null), new Promise(resolve => { timer = setTimeout(resolve, COMMUNES_PATIENCE_MS); })]);
        clearTimeout(timer);
        signal.throwIfAborted();
        if (known?.length && known.every(code => citySource(code)?.wholeDrawing)) return renderCities(known, signal);
      }
      try {
        await draw(nationalUrl.href, signal, { timeout: NATIONAL_TIMEOUT_MS });
        national = true;
      } catch { signal.throwIfAborted(); }
      tile.dataset.mpzpSource = national ? "KIMPZP" : "";
      if (national) {
        if (coords.z < 13) return;
        const pixels = nationalPixels();
        if (!pixels.includes(0)) return;
        nationalMarks = pixels.some(pixel => pixel !== 0);
      }
      if (coords.z < 13) throw new Error("Niedostępny rysunek krajowy.");
      tile.dataset.mpzpIssue = "ustalenie gmin w PRG";
      const codes = await communes;
      context.globalCompositeOperation = "destination-over";
      const sources = await drawCommunes(codes, signal);
      signal.throwIfAborted();
      describe(codes, sources, national, nationalMarks);
    }
    function start() {
      const controller = new AbortController();
      active = controller;
      tile.dataset.tileState = "loading";
      tile.dataset.mpzpPartial = "false";
      tile.dataset.mpzpIssue = "";
      render(controller.signal).then(() => finish(null), error => {
        // Keep a valid national image even when auxiliary municipal discovery fails.
        if (controller.signal.aborted) return;
        tile.dataset.mpzpPartial = "true";
        finish(tile.dataset.mpzpSource === "KIMPZP" ? null : error);
      });
      function finish(error) {
        if (controller.signal.aborted) return;
        tile.dataset.tileState = error ? "error" : "loaded";
        done(error, tile);
      }
    }
    tile.retryPlanningTile = () => { if (tile.dataset.tileState === "error") start(); };
    tile.cancelPlanningTile = () => { active.abort(); tile.dataset.tileState = "cancelled"; };
    start();
    return tile;
  };
  layer.on("tileunload tileabort", e => e.tile?.cancelPlanningTile?.());
  return layer;
}
