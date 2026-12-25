import { PRG_FEATURE_SERVICE } from "./search.js";
import { citySource, gisonSource, isGison, relayedSource } from "./mpzp-local-sources.js";
import { emptyTemplate, plainText as plain } from "./mpzp-point-info.js";
export { nationalPointPlans } from "./mpzp-point-info.js";

const MUNICIPAL_WMS = "https://vmpzp.igeomap.pl/cgi-bin/plany/";
const DRAWING = "app.RysunkiAktuPlanowania.MPZP";
const ACT = "app.AktPlanowaniaPrzestrzennego.MPZP";
const DRAWING_LAYERS = [DRAWING, "str", "pow", "lin", "pkt", "lzb", "gra"];
// Gdynia, Bielsko-Biała, Częstochowa, Rzeszów i Świdnica: nazwy warstw to numery albo daty wydania, więc warstwy rozpoznajemy po opisie.
const ACT_TITLE = /^(?:(?:APP\.)?AktPlanowaniaPrzestrzennego(?:\.MPZP$|_Zbiór APP\b)|GRANICA MPZP$|Plany_miejscowe$)/i;
const TERRAIN_TITLE = /^(?:Obowiązujące jednostki planów\b|PRZEZNACZENIE MPZP$|Przeznaczenie_terenow$)/i;
const DRAWING_TITLE = /^(?:LU\.ZoningElement|Przeznaczenia MPZP\b|Miejscowy Plan Zagospodarowania\b|Rysun(?:ek|ki) (?:MPZP|planu miejscowego)\b|RysunkiAktowPlanowaniaPrzestrzennegoMPZP$|APP\.RysunkiAktuPlanowania\.MPZP$)/i;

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

export function registryUrl(code, dataset = "MPZP", service = "przegladania") {
  if (!/^\d{6}$/.test(code)) throw new TypeError("Nieprawidłowy kod gminy.");
  return "https://integracja.gugik.gov.pl/eziudp/api.php?rodzaj=gminy&zbior=" + dataset + "&usluga=" + service + "&result=teryt,zbior,uslugi&teryt=" + code;
}

function serviceUrl(base, parameters) {
  const url = new URL(base);
  for (const [key, value] of parameters) url.searchParams.set(key, value);
  return url.href;
}

export async function municipalService(code, request) {
  const city = citySource(code);
  if (city) return city;
  let endpoints = [];
  try {
    const registry = await request(registryUrl(code), "json");
    endpoints = registry.data.filter(row => row.teryt?.split("_")[0] === code && /MPZP/i.test(row.zbior))
      .flatMap(row => row.uslugi?.przegladania ?? []).flatMap(address => {
        if (typeof address !== "string") return [];
        try {
          // EZiUDP publikuje adresy bezpośrednio lub z prefiksem rodzaju usługi „WMS=”.
          const url = new URL(address.trim().replace(/^WMS\s*=\s*/i, ""));
          // Wiele wpisów ma stary adres http, choć serwer działa też przez https.
          if (url.protocol === "http:" && !url.port) url.protocol = "https:";
          if (url.protocol !== "https:" || !/\.[a-z]{2,}$/.test(url.hostname) || url.port || url.username || url.password) return [];
          for (const key of [...url.searchParams.keys()]) if (/^(service|request|version)$/i.test(key)) url.searchParams.delete(key);
          url.hash = "";
          return [url.href];
        } catch { return []; }
      });
  } catch (error) { if (error.name === "AbortError") throw error; }
  let failure;
  // Wspólny serwer vmpzp ma limit zapytań, dlatego pytamy go tylko z wpisu gminy albo gdy spis nie podał żadnego adresu.
  for (const endpoint of new Set(endpoints.length ? endpoints : [municipalUrl(code)])) {
    try {
      const relayed = relayedSource(code, endpoint);
      if (relayed) return relayed;
      const xml = await request(capabilitiesUrl(code, endpoint), "text");
      const definition = isGison(endpoint) ? gisonSource(endpoint, xml) : municipalDrawingLayers(xml);
      // Serwer ArcGIS Poznania w ogłoszonym EPSG:4326 co trzeci obraz oddaje z dziurami albo pusty, a w EPSG:3857 zawsze pełny.
      // Usługa krajowa przekazuje te same niepełne obrazy, dlatego taki rysunek jest pobierany najpierw z miasta.
      if (definition?.layers.includes(DRAWING) && /\/MapServer\/WMSServer$/i.test(new URL(endpoint).pathname)) return { endpoint, ...definition, crs: "EPSG:3857", ownDrawing: true };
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
  const allNames = new Set(), acts = [], terrains = [];
  for (const layer of doc.querySelectorAll("Layer")) {
    const name = layer.querySelector(":scope > Name")?.textContent.trim();
    allNames.add(name);
    const title = layer.querySelector(":scope > Title")?.textContent.trim() || "";
    if (name && ACT_TITLE.test(title)) acts.push(name);
    if (name && TERRAIN_TITLE.test(title)) terrains.push(name);
    if (!name || (!DRAWING_LAYERS.includes(name) && !DRAWING_TITLE.test(title) && !TERRAIN_TITLE.test(title) && name !== "LU.ZoningElement")) continue;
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
  // Katalog bez żadnej warstwy to usługa, która nie działa, a nie gmina bez planów.
  if (![...allNames].some(Boolean)) throw new Error("Pusty katalog MPZP.");
  for (const [crs, names] of byCrs) {
    if (!names.length) continue;
    const layers = [...DRAWING_LAYERS.filter(n => names.includes(n)), ...names.filter(n => !DRAWING_LAYERS.includes(n))];
    const infoLayers = allNames.has(ACT) ? [ACT] : acts.length ? [...terrains.filter(n => names.includes(n)), ...acts] : names.includes("LU.ZoningElement") && allNames.has("LU.SpatialPlan")
      ? ["LU.ZoningElement","LU.SpatialPlan"] : layers.join() === "mpzp" ? [] : layers; // „mpzp” z geoportal2 to sam rysunek, bez opisu
    // Miasta podają w punkcie także dawne wersje planów i terenów, więc potrzeba więcej wierszy niż zwykle.
    return { crs, layers, infoLayers, ...(infoLayers.some(name => acts.includes(name)) ? { count: 30 } : {}) };
  }
  return null;
}

// Registered WMS servers may need geographic coordinates and have their own cascade parameters.
export function registeredMapUrl(service, nationalUrl, box) {
  const params = new URL(nationalUrl).searchParams;
  if (service.server) {
    const sr = service.crs.replace("EPSG:", "");
    return serviceUrl(service.endpoint, new URLSearchParams({ bbox: box.join(","), bboxSR: sr, imageSR: sr, size: params.get("width") + "," + params.get("height"),
      layers: "show:" + service.layers.join(","), format: "png32", transparent: "true", f: "image" }));
  }
  params.set("layers", service.layers.join(","));
  params.set("srs", service.crs);
  params.set("bbox", box.join(","));
  return serviceUrl(service.endpoint, params);
}

export function pointInfoUrl(endpoint, layers, { lat, lng }, { format = "text/html", srs = "EPSG:4326", count = 8 } = {}) {
  const delta = 0.00005;
  return serviceUrl(endpoint, new URLSearchParams({ SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo",
    LAYERS: layers, QUERY_LAYERS: layers, SRS: srs, BBOX: [lng-delta, lat-delta, lng+delta, lat+delta].map(v=>v.toFixed(8)).join(","),
    WIDTH: "101", HEIGHT: "101", X: "50", Y: "50", INFO_FORMAT: format, FEATURE_COUNT: String(count), FORMAT: "image/png", STYLES: "" }));
}
export function municipalInfoUrl(code, point) {
  return pointInfoUrl(municipalUrl(code), ACT, point);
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
  if (!plans.length && html.trim() && !emptyTemplate(html) && !/brak (?:wynik|danych)|no (?:results|features)|<!--.*?no/i.test(html)
      && !/^\s*(<\/?(?:html|body|div)\s*>\s*)*$/i.test(html)) throw new Error("Nierozpoznana odpowiedź gminnego WMS.");
  return plans;
}
