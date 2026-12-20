import { PRG_FEATURE_SERVICE } from "./search.js";

const MUNICIPAL_WMS = "https://vmpzp.igeomap.pl/cgi-bin/plany/";
const DRAWING = "app.RysunkiAktuPlanowania.MPZP";
const ACT = "app.AktPlanowaniaPrzestrzennego.MPZP";
const DRAWING_LAYERS = [DRAWING, "str", "pow", "lin", "pkt", "lzb", "gra"];

export function municipalUrl(code) {
  if (!/^\d{6}$/.test(code)) throw new TypeError("Nieprawidłowy kod gminy.");
  return MUNICIPAL_WMS + code;
}

export function communeQuery(geometry, sr) {
  const point = "x" in geometry;
  const query = new URL("0/query", PRG_FEATURE_SERVICE);
  query.search = new URLSearchParams({ geometry: JSON.stringify({ ...geometry, spatialReference: { wkid: sr } }),
    geometryType: point ? "esriGeometryPoint" : "esriGeometryEnvelope", inSR: String(sr),
    spatialRel: "esriSpatialRelIntersects", outFields: "teryt", returnGeometry: "false", f: "json" });
  return query.href;
}

export async function communesAt(geometry, sr, request) {
  const data = await request(communeQuery(geometry, sr));
  if (!Array.isArray(data?.features) || data.exceededTransferLimit) throw new Error("Niepełna odpowiedź PRG.");
  return [...new Set(data.features.map(f => f.attributes?.teryt).filter(s => /^\d{7}$/.test(s)).map(s => s.slice(0, 6)))];
}

export function registryUrl(code) {
  if (!/^\d{6}$/.test(code)) throw new TypeError("Nieprawidłowy kod gminy.");
  return "https://integracja.gugik.gov.pl/eziudp/api.php?rodzaj=gminy&zbior=MPZP&usluga=przegladania&result=teryt,zbior,uslugi&teryt=" + code;
}

function serviceUrl(base, parameters) {
  const url = new URL(base);
  for (const [key, value] of parameters) url.searchParams.set(key, value);
  return url.href;
}

export async function municipalService(code, request) {
  let endpoints = [];
  try {
    const registry = await request(registryUrl(code), "json");
    endpoints = registry.data.filter(row => row.teryt?.split("_")[0] === code && /MPZP/i.test(row.zbior))
      .flatMap(row => row.uslugi?.przegladania ?? []).flatMap(address => {
        if (typeof address !== "string") return [];
        try {
          // EZiUDP publikuje adresy bezpośrednio lub z prefiksem rodzaju usługi „WMS=”.
          const url = new URL(address.trim().replace(/^WMS\s*=\s*/i, ""));
          if (url.protocol !== "https:" || !/\.[a-z]{2,}$/.test(url.hostname) || url.port || url.username || url.password) return [];
          for (const key of [...url.searchParams.keys()]) if (/^(service|request|version)$/i.test(key)) url.searchParams.delete(key);
          url.hash = "";
          return [url.href];
        } catch { return []; }
      });
  } catch (error) { if (error.name === "AbortError") throw error; }
  let failure;
  for (const endpoint of new Set([...endpoints, municipalUrl(code)])) {
    try {
      const xml = await request(capabilitiesUrl(code, endpoint), "text");
      const definition = municipalDrawingLayers(xml);
      if (definition) return { endpoint, ...definition };
    } catch (error) {
      if (error.name === "AbortError") throw error;
      if (error.status !== 404) failure = error;
    }
  }
  if (failure) throw failure;
  return null;
}

export function capabilitiesUrl(code, endpoint = municipalUrl(code)) {
  return serviceUrl(endpoint, new URLSearchParams({ SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetCapabilities" }));
}

export function municipalDrawingLayers(xml, Parser = globalThis.DOMParser) {
  const doc = new Parser().parseFromString(xml, "text/xml");
  if (!["WMT_MS_Capabilities", "WMS_Capabilities"].includes(doc.documentElement.localName)) throw new Error("Niepoprawny katalog MPZP.");
  const byCrs = new Map([["EPSG:3857", []], ["EPSG:4326", []]]);
  const allNames = new Set();
  for (const layer of doc.querySelectorAll("Layer")) {
    const name = layer.querySelector(":scope > Name")?.textContent.trim();
    allNames.add(name);
    const title = layer.querySelector(":scope > Title")?.textContent.trim() || "";
    if (!name || (!DRAWING_LAYERS.includes(name) && !/^(?:LU\.ZoningElement|Przeznaczenia MPZP\b|Rysun(?:ek|ki) (?:MPZP|planu miejscowego)\b)/i.test(title)
        && name !== "LU.ZoningElement")) continue;
    const supported = new Set();
    for (let parent = layer; parent?.localName === "Layer"; parent = parent.parentElement) {
      if (/projekt|archiw|nieobowi|uchylon|w opracowaniu/i.test(parent.querySelector(":scope > Title")?.textContent ?? "")) {
        supported.clear();
        break;
      }
      for (const srs of parent.querySelectorAll(":scope > SRS, :scope > CRS")) {
        for (const crs of srs.textContent.trim().split(/\s+/)) supported.add(crs);
      }
    }
    for (const [crs, layers] of byCrs) if (supported.has(crs)) layers.push(name);
  }
  for (const [crs, names] of byCrs) {
    if (!names.length) continue;
    const layers = [...DRAWING_LAYERS.filter(n => names.includes(n)), ...names.filter(n => !DRAWING_LAYERS.includes(n))];
    const infoLayers = allNames.has(ACT) ? [ACT] : names.includes("LU.ZoningElement") && allNames.has("LU.SpatialPlan")
      ? ["LU.ZoningElement","LU.SpatialPlan"] : layers;
    return { crs, layers, infoLayers };
  }
  return null;
}

// Registered WMS servers may need geographic coordinates and have their own cascade parameters.
export function registeredMapUrl(service, nationalUrl, box) {
  const params = new URL(nationalUrl).searchParams;
  params.set("layers", service.layers.join(","));
  params.set("srs", service.crs);
  params.set("bbox", box.join(","));
  return serviceUrl(service.endpoint, params);
}

export function pointInfoUrl(endpoint, layers, { lat, lng }) {
  const delta = 0.00005;
  return serviceUrl(endpoint, new URLSearchParams({ SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo",
    LAYERS: layers, QUERY_LAYERS: layers, SRS: "EPSG:4326", BBOX: [lng-delta, lat-delta, lng+delta, lat+delta].map(v=>v.toFixed(8)).join(","),
    WIDTH: "101", HEIGHT: "101", X: "50", Y: "50", INFO_FORMAT: "text/html", FEATURE_COUNT: "8", FORMAT: "image/png", STYLES: "" }));
}
export function municipalInfoUrl(code, point) {
  return pointInfoUrl(municipalUrl(code), ACT, point);
}

function plain(raw) {
  const entities = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return raw.replace(/<[^>]*>/g, "").replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[0-9a-f]+);/gi, (original, entity) => {
    if (entity[0] !== "#") return entities[entity.toLowerCase()];
    const code = Number(entity.slice(1).replace(/^x/i, "0x"));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  }).trim();
}

// ArcGIS providers return the same feature in several scale-dependent tables.
export function nationalPointPlans(html) {
  if (!html.trim() || (!/<table\b/i.test(html) && /brak wyniku dla wskazanego obszaru/i.test(html))) return [];
  if (/xmlns:esri_wms=["']http:\/\/www\.esri\.com\/wms["']/i.test(html) && /<body>\s*<\/body>/i.test(html)) return [];
  const plans = new Map();
  const zonesByAct = new Map();
  for (const [table] of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row =>
      [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => plain(cell[1])));
    const labels = rows.shift()?.map(s => s.toLowerCase()) ?? [];
    for (const row of rows) {
      const get = (...names) => names.map(name => row[labels.indexOf(name)]).find(Boolean);
      const tytul = get("nazwa mpzp","nazwa planu","nazwaplanu","tytuł","tytul");
      const uchwala = get("uchwalenie","nr uchwały","uchwała","numeruchwały")
        || get("dokumentuchwalajacy")?.match(/\bnr\s+([A-Z\d][A-Z\d/.-]+)/i)?.[1];
      const zone = [get("oznaczenie","identyfikatorterenu","symbol"), get("opis_oznac","przeznaczenie","nazwa_terenu","opis_terenu","symbolterenu")].filter(Boolean).join(" – ");
      const act = JSON.stringify([uchwala,get("numerplanu")]);
      if (!tytul && uchwala && zone) zonesByAct.set(act, new Set([...(zonesByAct.get(act) ?? []),zone]));
      if (!tytul) continue;
      const key = JSON.stringify([tytul, uchwala || "", zone]);
      const href = get("www","link","linkdotekstu");
      const gml = get("lacze_gml");
      plans.set(key, { act, tytul, uchwala, zone, status: get("statusplanu","status","state"), data: get("data uchwalenia","datauchwalenia"),
        obowiazujeOd: get("data obowiązywania","datawejściawżycie"),
        links: [{ label: "Dokument planu", href }, { label: "GML", href: gml }].filter(link => link.href?.startsWith("https://")) });
    }
  }
  if (!plans.size) throw new Error("Nierozpoznana informacja punktowa KIMPZP.");
  return [...plans.values()].map(({act, ...plan}) => ({...plan, zone: plan.zone || [...(zonesByAct.get(act) ?? [])].join(", ")}));
}

// The service returns a flat list of bold field names separated by BR, one act per block.
// Only extract text and href attributes. Never instantiate third-party HTML as a page.
export function municipalPlans(html) {
  if (/ServiceException|ExceptionReport|msLoadMap|MapServer Message/i.test(html)) throw new Error("Błąd gminnego WMS.");
  const plans = [];
  for (const block of html.split(/<hr\b[^>]*>/i)) {
    const fields = new Map([...block.matchAll(/<b>(\w+)<\/b>\s*:\s*([\s\S]*?)<br\s*\/?>/gi)].map(m => [m[1], m[2]]));
    if (!fields.has("tytul")) continue;
    const value = key => plain(fields.get(key) || "");
    const links = [];
    for (const [key,label] of [["dokumentUchwalajacy","Uchwała"],["rysunek","Rysunek"],["app","GML"]]) {
      const match = fields.get(key)?.match(/\bhref\s*=\s*["'](https:\/\/[^"']+)["']/i);
      if (match) links.push({ label, href: plain(match[1]) });
    }
    plans.push({ tytul: value("tytul"), status: value("status"), data: value("data"), obowiazujeOd: value("obowiazujeOd"), links });
  }
  if (!plans.length && html.trim() && !/brak (?:wynik|danych)|no (?:results|features)|<!--.*?no/i.test(html)
      && !/^\s*(<\/?(?:html|body|div)\s*>\s*)*$/i.test(html)) throw new Error("Nierozpoznana odpowiedź gminnego WMS.");
  return plans;
}
