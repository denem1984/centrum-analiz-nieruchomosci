import { communesAt, municipalService, registeredMapUrl } from "./mpzp-municipal.js";
import { citySource } from "./mpzp-local-sources.js";
import { planningRequest } from "./planning-services.js";

// Usługa krajowa rysuje skan planu nawet kilkanaście sekund.
const NATIONAL_TIMEOUT_MS = 25000;
// Wspólny serwer iGeoMap ma limit zapytań, więc jest pytany dopiero po usłudze krajowej i tylko o puste miejsca.
const SHARED_SERVER = /\bigeomap\.pl\b/i;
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
  let openShared;
  const nationalAnswered = new Promise(resolve => { openShared = resolve; });
  async function catalogRequest(url, format) {
    if (SHARED_SERVER.test(url)) await nationalAnswered;
    return planningRequest(url, { fetchImpl, format });
  }
  function catalog(code) {
    if (!catalogs.has(code)) {
      if (catalogs.size >= 64) catalogs.delete(catalogs.keys().next().value);
      const task = municipalService(code, catalogRequest)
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
    async function draw(url, signal, { geographic = false, timeout = 12000, margin = 0, target }) {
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
    function blank() {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      return canvas;
    }
    function describe(codes, sources, national, nationalMarks) {
      const municipal = sources.some(s => s.status === "fulfilled" && s.value);
      if (municipal) tile.dataset.mpzpSource = nationalMarks ? "KIMPZP + WMS gminny" : "WMS gminny";
      const missing = codes.filter((_, i) => sources[i].status === "rejected" || (!national && !sources[i].value));
      tile.dataset.mpzpIssue = missing.length ? "WMS gminny (TERYT: " + missing.join(", ") + ")" : "";
      if (!national && !municipal) throw new Error("Brak dostępnej usługi rysunku MPZP.");
      tile.dataset.mpzpPartial = String(missing.length > 0);
    }
    // Gmina i usługa krajowa są pytane jednocześnie. Mapa od razu pokazuje to, co przyszło, a rysunek krajowy leży na wierzchu.
    // Miasto z kompletnym rysunkiem jest pytane samo, a usługa krajowa zostaje w rezerwie.
    async function render(signal) {
      const own = blank(), country = blank();
      const ownContext = own.getContext("2d"), countryContext = country.getContext("2d", { willReadFrequently: true });
      const paint = () => {
        context.clearRect(0, 0, size, size);
        context.drawImage(own, 0, 0);
        context.drawImage(country, 0, 0);
      };
      // Styl pokazuje taki kafelek przed końcem wczytywania. Raport PDF nadal czeka na komplet.
      const show = source => {
        tile.dataset.mpzpSource = source;
        tile.dataset.mpzpEarly = "true";
        paint();
      };
      const askNational = active => draw(nationalUrl.href, active, { timeout: NATIONAL_TIMEOUT_MS, target: countryContext });
      context.clearRect(0, 0, size, size);
      tile.dataset.mpzpSource = "";
      tile.dataset.mpzpEarly = "false";
      if (coords.z < 13) {
        await askNational(signal);
        return show("KIMPZP");
      }
      const communes = communesAt({ xmin, ymin, xmax, ymax }, 3857, url => planningRequest(url, { fetchImpl, signal }));
      let timer;
      const known = await Promise.race([communes.catch(() => null), new Promise(resolve => { timer = setTimeout(resolve, COMMUNES_PATIENCE_MS); })]);
      clearTimeout(timer);
      signal.throwIfAborted();
      const whole = Boolean(known?.length) && known.every(code => citySource(code)?.wholeDrawing);

      const stop = new AbortController(), both = AbortSignal.any([signal, stop.signal]);
      let national = false, nationalMarks = false, startNational, markCovered, codes = [];
      const started = new Promise(resolve => { startNational = resolve; });
      const covered = new Promise(resolve => { markCovered = resolve; });
      const answered = started.then(() => askNational(both)).then(() => {
        const pixels = new Uint32Array(countryContext.getImageData(0, 0, size, size).data.buffer);
        national = true;
        nationalMarks = pixels.some(pixel => pixel !== 0);
        show("KIMPZP");
        if (pixels.includes(0)) return;
        markCovered(true);
        stop.abort();
      }).catch(() => {}).finally(openShared);
      const drawCommune = async code => {
        const service = await catalog(code);
        both.throwIfAborted();
        if (!service?.layers.length) return false;
        if (SHARED_SERVER.test(service.endpoint)) {
          await answered;
          both.throwIfAborted();
        }
        const geographic = service.crs === "EPSG:4326";
        const ask = margin => draw(registeredMapUrl(service, nationalUrl, grownBox(geographic ? geoBox : box, margin)), both, { geographic, margin, target: ownContext });
        await ask(0).catch(error => {
          both.throwIfAborted();
          if (!error.again) throw error;
          return ask(MARGIN);
        });
        show(nationalMarks ? "KIMPZP + WMS gminny" : "WMS gminny");
        return true;
      };
      const drawn = communes.then(found => {
        codes = found;
        return Promise.allSettled(codes.map(drawCommune));
      }).then(async sources => {
        if (whole && sources.every(s => s.value)) return sources;
        startNational();
        await answered;
        return sources;
      }, async error => {
        await answered;
        tile.dataset.mpzpIssue = "ustalenie gmin w PRG";
        throw error;
      });
      if (whole) timer = setTimeout(startNational, CITY_PATIENCE_MS);
      else startNational();
      try {
        const sources = await Promise.race([covered, drawn]);
        signal.throwIfAborted();
        if (sources !== true) describe(codes, sources, national, nationalMarks);
      } finally {
        clearTimeout(timer);
        stop.abort();
      }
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
