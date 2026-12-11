export const ORTHO_WMS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/";
export const STANDARD_ORTHO_WMTS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution";
export const HD_ORTHO_LAYER_CLASS = "gugik-ortho-hd";
export const ORTHO_INDEX = ORTHO_WMS + "SkorowidzeWgAktualnosci";
export const ESRI_MAP = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer";
export const ESRI_TILES = ESRI_MAP + "/tile/{z}/{y}/{x}";
export const PHOTO_BASES = Object.freeze({
  high: { label: "Ortofotomapa GUGiK – wysoka rozdzielczość", short: "GUGiK HD", endpoint: "HighResolution", format: "image/png" },
  current: { label: "Ortofotomapa GUGiK – standardowa", short: "GUGiK standard", endpoint: "StandardResolution", format: "image/jpeg" },
  esri: { label: "Satelita – Esri World Imagery", short: "Satelita Esri" },
});

export const GUGIK_ATTRIBUTION = '© <a href="https://www.geoportal.gov.pl/" target="_blank" rel="noopener noreferrer">GUGiK</a> — ortofotomapa';
export const ESRI_ATTRIBUTION = "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community";

export function orthoWmsOptions(id, maxZoom = 22) {
  const definition = PHOTO_BASES[id];
  if (!definition?.endpoint) throw new TypeError("Nieznany podkład GUGiK.");
  return {
    layers: "Raster", styles: "", version: "1.1.1", format: definition.format,
    transparent: id === "high", maxZoom, attribution: GUGIK_ATTRIBUTION,
  };
}

export function createOrthoLayer(L, id, maxZoom = 22) {
  if (id === "current") {
    const url = STANDARD_ORTHO_WMTS + "?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default"
      + "&FORMAT=image%2Fjpeg&TILEMATRIXSET=EPSG%3A3857&TILEMATRIX=EPSG%3A3857%3A{z}&TILEROW={y}&TILECOL={x}";
    return L.tileLayer(url, { maxZoom, maxNativeZoom: 19, updateWhenIdle: true, updateWhenZooming: false,
      crossOrigin: "anonymous", attribution: GUGIK_ATTRIBUTION });
  }
  const options = orthoWmsOptions(id, maxZoom);
  // Reuse the displayed tile in PDF without a second, CORS-enabled download.
  return L.tileLayer.wms(ORTHO_WMS + PHOTO_BASES[id].endpoint, {
    ...options, crs: L.CRS?.EPSG3857, uppercase: true, crossOrigin: "anonymous", className: HD_ORTHO_LAYER_CLASS,
  });
}

const indexLayerName = /^SkorowidzeOrtofotomapy(?:20\d{2}|Starsze)$/;
const number = new Intl.NumberFormat("pl", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeZone: "UTC" });
const earthRadius = 6378137;

function serviceUrl(endpoint, values) {
  return endpoint + "?" + new URLSearchParams(values);
}

export const indexCapabilitiesUrl = () => serviceUrl(ORTHO_INDEX, {
  SERVICE: "WMS", REQUEST: "GetCapabilities", VERSION: "1.1.1",
});

export function indexLayers(xml) {
  const names = Array.from(xml.matchAll(/<Name>\s*(SkorowidzeOrtofotomapy(?:20\d{2}|Starsze))\s*<\/Name>/g), (row) => row[1]);
  return [...new Set(names)];
}

function projectedPoint({ lat, lng }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) {
    throw new TypeError("Nieprawidłowy środek mapy.");
  }
  return [earthRadius * lng * Math.PI / 180, earthRadius * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
}

export function imageryBounds([x, y], side) {
  const half = side / 2;
  return [x - half, y - half, x + half, y + half].map((value) => value.toFixed(3)).join(",");
}

export function indexInfoUrl(point, layers) {
  const names = layers.filter((layer) => indexLayerName.test(layer)).join(",");
  if (!names) throw new Error("Skorowidz nie wskazał warstw arkuszy.");
  return serviceUrl(ORTHO_INDEX, {
    SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo", SRS: "EPSG:3857",
    BBOX: imageryBounds(projectedPoint(point), 320), WIDTH: 640, HEIGHT: 640, FORMAT: "image/png", STYLES: "",
    LAYERS: names, QUERY_LAYERS: names, X: 320, Y: 320, INFO_FORMAT: "text/html", FEATURE_COUNT: 10,
  });
}

export function esriInfoUrl(point, zoom) {
  const center = projectedPoint(point);
  const side = 2 * Math.PI * earthRadius / 2 ** Math.min(19, Math.max(0, Math.round(zoom)));
  return serviceUrl(ESRI_MAP + "/identify", {
    f: "json", geometry: center.map((value) => value.toFixed(3)).join(","),
    geometryType: "esriGeometryPoint", sr: "3857", layers: "visible:5,6,7,8,9,10,11,12,13,14,15,16,17,18",
    tolerance: 1, mapExtent: imageryBounds(center, side), imageDisplay: "256,256,96", returnGeometry: false,
  });
}

function imageDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return null;
  const timestamp = new Date(value + "T00:00:00Z");
  return !Number.isNaN(+timestamp) && timestamp.toISOString().slice(0, 10) === value ? value : null;
}

function resolution(value) {
  const meters = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(meters) && meters > 0 && meters <= 200 ? meters : null;
}

function compareImage(a, b) {
  return b.date.localeCompare(a.date) || (a.meters ?? Infinity) - (b.meters ?? Infinity);
}

export function parseOrthoIndex(html) {
  const items = [];
  // MapServer's HTML describes arkusze in inert data objects. Only read the listed scalar fields.
  const boxes = /\bskor[A-Za-z0-9]+\.push\(\{([^\r\n]*?)\}\);/g;
  for (const [, object] of html.matchAll(boxes)) {
    const fields = new Map(Array.from(object.matchAll(/(?:^|,\s*)(aktualnosc|wielkoscPiksela|kolor):"([^"\r\n]*)"/g),
      ([, key, value]) => [key, value]));
    const captured = imageDate(fields.get("aktualnosc"));
    const meters = resolution(fields.get("wielkoscPiksela"));
    if (captured && meters && fields.get("kolor") === "RGB") items.push({ date: captured, meters });
  }
  items.sort(compareImage);
  return {
    high: items.find(({ meters }) => meters <= .1) ?? null,
    current: items.find(({ meters }) => meters > .1) ?? null,
  };
}

export function parseEsriImagery(data) {
  const unique = new Map();
  for (const item of Array.isArray(data?.results) ? data.results : []) {
    if (!Number.isInteger(item.layerId) || item.layerId < 5 || item.layerId > 18) continue;
    const fields = item.attributes;
    const raw = String(fields?.SRC_DATE ?? "");
    if (!/^\d{8}$/.test(raw)) continue;
    const captured = imageDate(raw.slice(0, 4) + "-" + raw.slice(4, 6) + "-" + raw.slice(6));
    const meters = resolution(fields.SRC_RES);
    if (captured) unique.set(captured + "/" + meters, { date: captured, meters });
  }
  return unique.size === 1 ? unique.values().next().value : null;
}

let capabilities;
async function getText(url, signal) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(16_000)].filter(Boolean)) });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.text();
}

export function createImageryClient() {
  return {
    async gugik(point, signal) {
      capabilities ??= getText(indexCapabilitiesUrl()).then((xml) => {
        const names = indexLayers(xml);
        if (!names.length) throw new Error("Brak warstw w skorowidzu.");
        return names;
      }).catch((error) => { capabilities = null; throw error; });
      const names = await capabilities;
      signal.throwIfAborted();
      const sourceUrl = indexInfoUrl(point, names);
      try {
        return { ...parseOrthoIndex(await getText(sourceUrl, signal)), sourceUrl };
      } catch {
        signal.throwIfAborted();
        return { sourceUrl, unavailable: true };
      }
    },
    async esri(point, zoom, signal) {
      return parseEsriImagery(JSON.parse(await getText(esriInfoUrl(point, zoom), signal)));
    },
  };
}

export function describeImagery(info) {
  if (!info) return "data niepotwierdzona";
  const size = info.meters == null ? "" : " · piksel źródłowy " + number.format(info.meters * 100) + " cm";
  return date.format(new Date(info.date + "T00:00:00Z")) + size;
}

export function newestImagery(entries) {
  return entries.filter(({ info }) => info).sort((a, b) => compareImage(a.info, b.info))[0] ?? null;
}
