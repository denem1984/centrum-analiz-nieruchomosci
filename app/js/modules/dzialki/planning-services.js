import { BACKENDS } from "../../config.js";
import { wrosipPlanInfoUrl } from "./wrosip.js";
import { communesAt, municipalInfoUrl, municipalPlans, municipalService, municipalUrl, nationalPointPlans, pointInfoUrl } from "./mpzp-municipal.js";
import { gisonPlans } from "./mpzp-point-info.js";
import { citySource, planningCommune } from "./mpzp-local-sources.js";
import { loadCityPlans } from "./mpzp-city.js";

export const MPZP_WMS = "https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego";
export const POG_RU_WMS = "https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/ows";
const MPZP_RU_WMS = "https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-mpzp/ows";
export const MPZP_RU_WFS = "https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/app-mpzp/wfs";
export const POG_GUGIK_WMS = "https://mapy.geoportal.gov.pl/wss/ext/ProjektowanePlanyOgolneGmin";
export const POG_RU_WFS = "https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/app-pog/wfs";
export const EMAPA_POG_BASE = "https://wms.e-mapa.net/cgi-bin/pog/";
export const IGEOMAP_POG_BASE = "https://pog.igeomap.pl/cgi-bin/pog/";
export const PLANNING_LAYERS = Object.freeze({
  mpzp: { label: "MPZP – plany miejscowe", url: MPZP_WMS, layers: "plany,raster,wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt,granice", version: "1.1.1", styles: "", crs: "EPSG3857", opacity: 0.6, tileSize: 1024 },
  buildingLines: { label: "Linie zabudowy w MPZP (w tym nieprzekraczalne)", url: MPZP_WMS, layers: "wektor-lzb", version: "1.3.0", styles: "default", crs: "EPSG3857", opacity: 0.95, tileSize: 256 },
  pogAdopted: { label: "Plan ogólny gminy – obowiązujący", url: POG_RU_WMS, layers: "APP.POG.PrawnieWiazacyLubRealizowany", version: "1.3.0", styles: "", crs: "EPSG4326", opacity: 0.6, tileSize: 256 },
  pogPending: { label: "Plan ogólny gminy – w trakcie przyjmowania", url: POG_RU_WMS, layers: "APP.POG.WTrakciePrzyjmowania", version: "1.3.0", styles: "", crs: "EPSG4326", opacity: 0.6, tileSize: 256 },
  pogDraftRu: { label: "Plan ogólny gminy – projektowany (Rejestr Urbanistyczny)", url: POG_RU_WMS, layers: "APP.POG.WOpracowaniu", version: "1.3.0", styles: "", crs: "EPSG4326", opacity: 0.6, tileSize: 256 },
  pogDraftGugik: { label: "Plan ogólny gminy – projektowany (GUGiK)", url: POG_GUGIK_WMS, layers: "strefaPlanistyczna", version: "1.3.0", styles: "default", crs: "EPSG3857", opacity: 0.6, tileSize: 256 },
});

export const NO_MPZP = "Źródła nie podały planu miejscowego w tym punkcie, ale może go pokazywać rysunek na mapie.";
export function nationalInfoUrl(latlng) {
  return pointInfoUrl(MPZP_WMS, "granice,raster,wektor-str,wektor-lzb,wektor-lin,wektor-pow,wektor-pkt", point(latlng));
}
export const RU_PLAN_INFO_RADIUS = 0.00005;
const RU_ADOPTED = "PrawnieWiazacyLubRealizowany";
export const POG_RU_STATUSES = Object.freeze({ pogAdopted: RU_ADOPTED, pogPending: "WTrakciePrzyjmowania", pogDraftRu: "WOpracowaniu" });
const RU_POG_ZONES = ["SW", "SJ", "SZ", "SU", "SH", "SP", "SR", "SI", "SN", "SC", "SG", "SO", "SK"];

// Public GetFeatureInfo example from GUGiK's KIMPZP documentation. Opened by the user.
export function buildMpzpMapInfoLink([east, north]) {
  if (![east, north].every(Number.isFinite)) throw new TypeError("Nieprawidłowy punkt EPSG:2180.");
  const layers = "granice,raster,wektor-str,wektor-lzb,wektor-lin,wektor-pow,wektor-pkt";
  return MPZP_WMS + "?" + new URLSearchParams({
    SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo",
    LAYERS: layers, QUERY_LAYERS: layers, SRS: "EPSG:2180",
    BBOX: [east - 50, north - 50, east + 50, north + 50].map(value => value.toFixed(2)).join(","),
    WIDTH: "101", HEIGHT: "101", X: "50", Y: "50",
    FORMAT: "image/png", INFO_FORMAT: "text/html", TRANSPARENT: "TRUE",
  });
}

function point(latlng) {
  const { lat, lng } = latlng ?? {};
  if (![lat, lng].every(Number.isFinite) || lat < -90 || lat > 90 || lng < -180 || lng > 180) throw new TypeError("Nieprawidłowy punkt mapy.");
  return latlng;
}
function commune(teryt) {
  if (!/^\d{6}$/.test(teryt ?? "")) throw new TypeError("Wymagany jest sześciocyfrowy kod gminy.");
  return teryt;
}

export function buildRuPlanInfoUrl(kind, latlng, layerId = "pogAdopted") {
  const { lat, lng } = point(latlng);
  if (kind !== "mpzp" && kind !== "pog") throw new TypeError("Nieznany typ planu.");
  const isPog = kind === "pog";
  const status = POG_RU_STATUSES[layerId];
  if (isPog && !Object.hasOwn(POG_RU_STATUSES, layerId)) throw new TypeError("Nieznany status planu ogólnego.");
  const layers = isPog ? [PLANNING_LAYERS[layerId].layers, ...[...RU_POG_ZONES, "ObszarUzupelnieniaZabudowy"].map(code => "APP.POG." + code + "." + status)].join(",")
    : Object.values(POG_RU_STATUSES).map(name => "APP.MPZP." + name).join(",");
  // WMS 1.3.0 with EPSG:4326 uses latitude followed by longitude.
  const bbox = [lat - RU_PLAN_INFO_RADIUS, lng - RU_PLAN_INFO_RADIUS, lat + RU_PLAN_INFO_RADIUS, lng + RU_PLAN_INFO_RADIUS];
  return (isPog ? POG_RU_WMS : MPZP_RU_WMS) + "?" + new URLSearchParams({
    SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetFeatureInfo", LAYERS: layers, QUERY_LAYERS: layers,
    STYLES: "", CRS: "EPSG:4326", BBOX: bbox.map(value => value.toFixed(8)).join(","),
    WIDTH: "101", HEIGHT: "101", I: "50", J: "50", FORMAT: "image/png", INFO_FORMAT: "application/json", FEATURE_COUNT: "8",
  });
}

// Etap planu miejscowego z Rejestru. Pusty oznacza plan obowiązujący.
export const mpzpStage = status => /w\s+opracowaniu/i.test(status ?? "") ? "PROJEKT – nie obowiązuje"
  : /w\s+trakcie\s+przyjmowania/i.test(status ?? "") ? "UCHWALONY LUB W TRAKCIE PRZYJMOWANIA – sprawdź datę wejścia w życie" : "";

export async function loadRuPlanInfo(kind, latlng, options) {
  const data = await planningRequest(buildRuPlanInfoUrl(kind, latlng, options?.layerId), options);
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("Nieprawidłowa odpowiedź Rejestru Urbanistycznego.");
  const plans = [], zones = [], infill = [];
  for (const { properties: fields } of data.features) {
    const href = fields?.["Link do Rejestru Urbanistycznego"];
    if (kind === "pog" && /OUZ$/.test(fields?.Oznaczenie)) infill.push(fields.Oznaczenie);
    else if (kind === "pog" && fields?.Oznaczenie) {
      zones.push({
        oznaczenie: fields.Oznaczenie, nazwa: fields.Nazwa,
        profilPodstawowy: fields["Profil podstawowy"], profilDodatkowy: fields["Profil dodatkowy"],
        maksNadziemnaIntensywnoscZabudowy: fields["Maksymalna nadziemna intensywność zabudowy"],
        maksUdzialPowierzchniZabudowy: fields["Maksymalny udział powierzchni zabudowy"],
        maksWysokoscZabudowy: fields["Maksymalna wysokość zabudowy"],
        minUdzialPowierzchniBiologicznieCzynnej: fields["Minimalny udział powierzchni biologicznie czynnej"],
      });
    } else if (fields?.["Tytuł"]) {
      const date = fields["Wersja obowiązuje od"];
      const etap = kind === "mpzp" ? mpzpStage(fields.Status) : "";
      const details = kind === "pog" ? { id: fields.Identyfikator, wersjaOd: date, wejscieWZycie: fields["Data wejścia w życie"],
        nrUchwaly: fields["Numer uchwały"] ?? fields["Nr uchwały"], dataUchwaly: fields["Data uchwały"],
        dataPublikacji: fields["Data publikacji"] } : { ...(fields.Identyfikator ? { ruId: fields.Identyfikator } : {}), ...(etap ? { etap, wersjaOd: date } : { obowiazujeOd: date }) };
      plans.push({ tytul: fields["Tytuł"], status: fields.Status, ...details,
        href, links: href ? [{ label: "Rejestr Urbanistyczny", href }] : [] });
    } else {
      throw new Error("Nie rozpoznano danych aktu planowania przestrzennego.");
    }
  }
  return { plans, plan: plans[0] ?? null, zones, infill };
}

export function buildMpzpInfoUrl(latlng, teryt) {
  point(latlng);
  return BACKENDS.Dzialki.baseUrl + "/api/mpzp-gmina-info?teryt=" + commune(teryt) + "&lat=" + latlng.lat + "&lon=" + latlng.lng;
}
export function buildDzinfoUrl(parcelId) {
  if (!/^\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?[0-9A-Za-z./-]{1,32}$/.test(parcelId ?? "")) throw new TypeError("Nieprawidłowy identyfikator działki.");
  const url = new URL(BACKENDS.Dzialki.baseUrl + "/api/dzinfo");
  url.searchParams.set("id", parcelId);
  return url.toString();
}
export function buildEmapaCapabilitiesUrl(teryt) {
  return EMAPA_POG_BASE + commune(teryt) + "?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0";
}
export function buildEmapaInfoUrl(teryt, projected) {
  const [e, n] = projected ?? [];
  if (![e, n].every(Number.isFinite)) throw new TypeError("Nieprawidłowy punkt EPSG:2180.");
  const layers = encodeURIComponent("app.StrefaPlanistyczna,app.AktPlanowaniaPrzestrzennego.POG");
  return EMAPA_POG_BASE + commune(teryt) + "?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=" + layers
    + "&QUERY_LAYERS=" + layers + "&STYLES=%2C&SRS=EPSG:2180&BBOX=" + [e - 20, n - 20, e + 20, n + 20].join(",")
    + "&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text%2Fxml&FEATURE_COUNT=5&FORMAT=image%2Fpng";
}
export function buildDraftZoneInfoUrl({ bbox, size, pixel }) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite)
      || ![size?.x, size?.y, pixel?.x, pixel?.y].every(Number.isFinite) || size.x < 1 || size.y < 1) throw new TypeError("Nieprawidłowy widok mapy.");
  return POG_GUGIK_WMS + "?" + new URLSearchParams({
    SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetFeatureInfo", LAYERS: "strefaPlanistyczna", QUERY_LAYERS: "strefaPlanistyczna",
    STYLES: "default", CRS: "EPSG:3857", BBOX: bbox.join(","), WIDTH: String(size.x), HEIGHT: String(size.y),
    FORMAT: "image/png", INFO_FORMAT: "text/html", I: String(Math.max(0, Math.min(size.x - 1, Math.floor(pixel.x)))),
    J: String(Math.max(0, Math.min(size.y - 1, Math.floor(pixel.y)))),
  });
}
export function buildPlanningGetMapUrl(id, bbox, width = PLANNING_LAYERS[id]?.tileSize, height = width) {
  const def = PLANNING_LAYERS[id];
  if (!def || !Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite)
      || ![width, height].every((v) => Number.isInteger(v) && v > 0)) throw new TypeError("Nieprawidłowy kafelek planowania.");
  // Leaflet WMS emits lowercase bbox unless its uppercase option is explicitly set.
  const params = new URLSearchParams({ service: "WMS", request: "GetMap", layers: def.layers, styles: def.styles,
    format: "image/png", transparent: "true", version: def.version, width: String(width), height: String(height),
    [def.version === "1.3.0" ? "crs" : "srs"]: def.crs.replace("EPSG", "EPSG:"),
  });
  return def.url + "?" + params + "&bbox=" + bbox.join(",");
}

export function safePlanningHref(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function parseEmapaInfo(xml, Parser = globalThis.DOMParser) {
  const doc = new Parser().parseFromString(xml, "text/xml");
  if (doc.querySelector("parsererror") || /ServiceException|ExceptionReport/.test(xml)) throw new Error("Nieprawidłowa odpowiedź POG.");
  const zones = [];
  let plan = null;
  for (const layer of doc.querySelectorAll("Layer")) {
    for (const feature of layer.querySelectorAll("Feature")) {
      const fields = Object.fromEntries([...feature.querySelectorAll("Attribute")].map((node) => [node.getAttribute("name"), node.getAttribute("value")]));
      if (layer.getAttribute("name") === "app.StrefaPlanistyczna") zones.push(fields);
      else if (layer.getAttribute("name") === "app.AktPlanowaniaPrzestrzennego.POG" && !plan) plan = fields;
    }
  }
  return { zones, plan };
}

export function parseDraftZoneInfo(html, Parser = globalThis.DOMParser) {
  // Only text from a detached, resource-free document is read; service markup is never mounted.
  const inert = String(html).replace(/<(script|style|iframe|object|embed|video|audio)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(?:img|link|source|iframe|object|embed)\b[^>]*>/gi, "");
  if (/ServiceException|ExceptionReport/.test(inert)) throw new Error("Usługa zwróciła błąd strefy.");
  const doc = new Parser().parseFromString(inert, "text/html");
  return [...doc.querySelectorAll(".accordion-content ul")].map((ul) => {
    const result = {};
    for (const row of ul.querySelectorAll("li")) {
      const labelNode = row.querySelector(".list-item-value");
      if (!labelNode) continue;
      const label = labelNode.textContent.trim();
      const value = row.textContent.replace(labelNode.textContent, "").trim();
      if (label && value) Object.defineProperty(result, label, { value, enumerable: true });
    }
    return result;
  }).filter((record) => record.Oznaczenie || record.Symbol || record.Nazwa).slice(0, 2);
}

const RETRY_PAUSE_MS = 60000;
const pausedHosts = new WeakMap();
// Jedno ponowienie po przerwie. Gdy i ono zawiedzie, przez minutę nie ponawiamy zapytań do tego serwera.
// Serwer, który milczał przez cały limit czasu, nie dostaje ponowienia, bo podwajałoby to czekanie.
export async function planningRequest(url, { retryDelay, ...options } = {}) {
  const { signal, fetchImpl = globalThis.fetch } = options;
  try { return await requestOnce(url, options); } catch (error) {
    signal?.throwIfAborted();
    if (retryDelay === undefined || error.status < 500 || error.name === "TimeoutError") throw error;
    if (!pausedHosts.has(fetchImpl)) pausedHosts.set(fetchImpl, new Map());
    const paused = pausedHosts.get(fetchImpl), { host } = new URL(url);
    if (Date.now() < (paused.get(host) ?? 0)) throw error;
    await new Promise(resolve => setTimeout(resolve, retryDelay));
    signal?.throwIfAborted();
    try { return await requestOnce(url, options); } catch (repeated) {
      signal?.throwIfAborted();
      paused.set(host, Date.now() + RETRY_PAUSE_MS);
      throw repeated;
    }
  }
}

async function requestOnce(url, { signal, fetchImpl = globalThis.fetch, format = "json", timeout = 20000 }) {
  const response = await fetchImpl(url, { method: "GET", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout) });
  if (!response.ok) throw Object.assign(new Error("Usługa planowania nie odpowiedziała poprawnie."), { status: response.status });
  return format === "json" ? response.json() : response.text();
}

// Ta sama warstwa aktów występuje jako lista pogrubionych pól (iGeoMap) albo jako tabela.
const municipalPointPlans = html => /<b>tytul<\/b>/i.test(html) ? municipalPlans(html) : nationalPointPlans(html);

// Pomiar z 25.12.2026: usługa krajowa podaje plan najdalej po 3 sekundach. Dłuższa cisza kończy się błędem albo brakiem odpowiedzi.
const NATIONAL_PATIENCE_MS = 3000;
const SOURCE_TIMEOUT_MS = 10000;
// Po takiej ciszy usług planów okienko pokazuje plan z Rejestru, a oznaczenie terenu dochodzi później.
const PREVIEW_MS = 500;
// Gmina, której serwer i usługa krajowa zwróciły błąd, przez ten czas nie jest o niego pytana ponownie.
const REFUSED_MS = 300000;
const refusedServices = new WeakMap();
// „refusalsOf” wskazuje wspólną pamięć, gdy kolejne punkty działki są czytane własną nakładką na fetch.
function refusals({ fetchImpl = globalThis.fetch, refusalsOf = fetchImpl }) {
  if (!refusedServices.has(refusalsOf)) refusedServices.set(refusalsOf, new Map());
  return refusedServices.get(refusalsOf);
}

export async function loadMpzp(latlng, parcelId, options = {}) {
  // „pointOnly” to kolejny punkt tej samej działki: bez opisu całej działki i bez Rejestru, jeśli podał już granice.
  const { signal, backendAvailable = true, includeDrawing = false, pointOnly = false, askRegister = !pointOnly, nationalPatience = NATIONAL_PATIENCE_MS, onPreview, previewDelay = PREVIEW_MS, onNational, fresh = false } = options;
  let drawingSource;
  let failed = !backendAvailable;
  // Awaria jednego źródła nie ma znaczenia, gdy plan podało inne. Bez planu wynik pozostaje niepełny.
  let sourceFailed = false;
  let municipalEmpty = false;
  let drawingOnly = false;
  let serviceRefused = false;
  let teryt = /^\d{6}_/.test(parcelId ?? "") ? planningCommune(parcelId.slice(0, 6)) : null;
  const read = (url) => planningRequest(url, options).catch((error) => {
    if (options.signal?.aborted) throw error;
    sourceFailed = true;
    return null;
  });
  let registerTask, previewTimer;
  const registerPlans = () => registerTask ??= readRegister();
  const readRegister = async () => {
    if (!askRegister) return [];
    try {
      const { plans } = await loadRuPlanInfo("mpzp", latlng, options);
      return [...plans.filter(plan => !plan.etap), ...plans.filter(plan => plan.etap)];
    } catch { signal?.throwIfAborted(); sourceFailed = true; }
    return [];
  };
  const plansTask = (async () => {
    if (!teryt) {
      try {
        const codes = await communesAt({ x: latlng.lng, y: latlng.lat }, 4326, url => planningRequest(url, options));
        if (codes.length === 1) teryt = planningCommune(codes[0]);
      } catch { signal?.throwIfAborted(); sourceFailed = true; }
    }
    const city = teryt ? citySource(teryt) : null;
    const cityFirst = Boolean(city?.server || city?.first);
    if (cityFirst) {
      if (includeDrawing && city.layers.length) drawingSource = city;
      try {
        // Miasto podaje komplet własnych planów, a usługa krajowa ich nie ma albo zna tylko oznaczenie terenu.
        const plans = city.server ? await loadCityPlans(city, latlng, url => planningRequest(url, options))
          : nationalPointPlans(await planningRequest(pointInfoUrl(city.endpoint, city.infoLayers.join(","), latlng), { ...options, format: "text" })).map(plan => ({ ...plan, source: "WMS gminy" }));
        municipalEmpty = !plans.some(plan => !plan.etap);
        return plans.length || city.server ? plans : registerPlans();
      } catch { signal?.throwIfAborted(); sourceFailed = true; }
    }
    const gmina = teryt && backendAvailable ? await read(buildMpzpInfoUrl(latlng, teryt)) : null;
    if (gmina && (!Array.isArray(gmina.plans) || gmina.error || gmina.exists === null)) sourceFailed = true;
    if (pointOnly && sourceFailed) throw new Error("Usługa Działki nie odczytała tego punktu.");
    const gminaPlans = Array.isArray(gmina?.plans) ? gmina.plans : [];
    if (pointOnly && gmina?.exists) return gminaPlans.length ? gminaPlans : registerPlans();
    if (gminaPlans.length && (!includeDrawing || gminaPlans.some(plan => typeof plan?.zone === "string" && plan.zone.trim()))) return gminaPlans;
    const refused = gmina && !fresh ? refusals(options).get(teryt) : null;
    if (refused && Date.now() < refused.until) {
      if (includeDrawing && refused.service.layers.length) drawingSource = refused.service;
      sourceFailed = serviceRefused = true;
      return gminaPlans.length ? gminaPlans : registerPlans();
    }
    if (onPreview && !gminaPlans.length) previewTimer = setTimeout(() => {
      registerPlans().then(plans => { if (previewTimer && plans.some(plan => !plan.etap)) onPreview(plans); }).catch(() => {});
    }, previewDelay);
    let nationalPlans = [], nationalFailed = false, refusing = null;
    const unneeded = new AbortController();
    const national = planningRequest(nationalInfoUrl(latlng), { timeout: SOURCE_TIMEOUT_MS, ...options, format: "text", signal: signal ? AbortSignal.any([signal, unneeded.signal]) : unneeded.signal })
      .then(html => { nationalPlans = nationalPointPlans(html); }).catch(() => { nationalFailed = true; }).then(() => true);
    // Pytanie o plan jest już w kolejce przeglądarki, więc rysunek go nie wyprzedzi.
    onNational?.();
    // Gdy usługa krajowa milczy, serwer gminy jest pytany bez dalszego czekania na nią.
    let patience;
    const answered = await Promise.race([national, new Promise(resolve => { patience = setTimeout(resolve, nationalPatience, false); })]);
    clearTimeout(patience);
    signal?.throwIfAborted();
    if (nationalPlans.some(plan => plan.zone)) return nationalPlans;
    if (teryt && !cityFirst) {
      const standard = municipalUrl(teryt);
      // Wspólny limit na spis, katalog i odczyt punktu, żeby milczenie serwera gminy nie sumowało się z milczeniem usługi krajowej.
      const limit = AbortSignal.timeout(options.timeout ?? SOURCE_TIMEOUT_MS);
      const municipal = { ...options, signal: signal ? AbortSignal.any([signal, limit]) : limit };
      // Usługa Działki zapytała już wspólny serwer vmpzp o ten punkt.
      let checkedStandard = Boolean(gmina);
      try {
        const service = await municipalService(teryt, async (url, format) => {
          // Przeglądarka nie widzi kodu 404 z vmpzp i zgłasza awarię, a usługa Działki już ustaliła, że nie ma tam tej gminy.
          if (gmina?.exists === false && url.startsWith(standard)) throw Object.assign(new Error("Brak gminy na wspólnym serwerze planów."), { status: 404 });
          return planningRequest(url, { ...municipal, format });
        });
        if (service) {
          if (includeDrawing && service.layers.length) drawingSource = service;
          const layers = service.infoLayers.join(",");
          const isStandard = service.endpoint === standard && layers === "app.AktPlanowaniaPrzestrzennego.MPZP";
          if (isStandard && gmina && !gmina.error) municipalEmpty = !gminaPlans.length;
          else if (layers) {
            const url = pointInfoUrl(service.endpoint, layers, latlng, { format: service.infoFormat, srs: service.gison ? service.crs : undefined, count: service.count });
            checkedStandard ||= isStandard;
            const html = await planningRequest(url, { ...municipal, format: "text" });
            if (/<Ser(?:ver|vice)Exception\b/.test(html)) refusing = service;
            const plans = service.gison ? gisonPlans(html) : isStandard ? municipalPlans(html) : municipalPointPlans(html);
            if (plans.length) {
              unneeded.abort();
              return plans.map(plan => ({ ...plan, source: "WMS gminy" }));
            }
            municipalEmpty = true;
          } else drawingOnly = true;
        }
      } catch { signal?.throwIfAborted(); sourceFailed = true; }
      if (!checkedStandard && !municipalEmpty && !nationalPlans.length) {
        try {
          const html = await planningRequest(municipalInfoUrl(teryt, latlng), { timeout: SOURCE_TIMEOUT_MS, ...options, format: "text" });
          const plans = municipalPlans(html);
          if (plans.length) {
            unneeded.abort();
            return plans.map(plan => ({ ...plan, source: "WMS gminy" }));
          }
          municipalEmpty = true;
        } catch (error) { signal?.throwIfAborted(); if (error.status !== 404) sourceFailed = true; }
      }
    }
    if (!answered) {
      await national;
      signal?.throwIfAborted();
      if (nationalPlans.some(plan => plan.zone)) return nationalPlans;
    }
    // Usługa krajowa tylko pośredniczy w planach gminy. Jej błąd nie ma znaczenia, gdy odpowiedział serwer gminy.
    if (nationalFailed && !municipalEmpty) sourceFailed = true;
    if (gmina && nationalFailed && refusing) {
      serviceRefused = true;
      refusals(options).set(teryt, { service: refusing, until: Date.now() + REFUSED_MS });
    }
    if (gminaPlans.length) return gminaPlans;
    if (nationalPlans.length) return nationalPlans;
    return registerPlans();
  })().finally(() => { clearTimeout(previewTimer); previewTimer = null; });
  const [plans, details] = await Promise.all([plansTask, backendAvailable && parcelId && !pointOnly ? read(buildDzinfoUrl(parcelId)).then(data => { failed ||= data === null; return data; }) : null]);
  if (details?.error) failed = true;
  // Sam projekt nie zastępuje odpowiedzi źródła, które mogło znać plan obowiązujący.
  const result = { plans, mpzp: details?.mpzp ?? null, incomplete: failed || (sourceFailed && !plans.some(plan => !plan?.etap)), municipalEmpty };
  if (failed) result.detailsFailed = true;
  if (drawingOnly) result.drawingOnly = true;
  if (drawingSource) result.drawingSource = drawingSource;
  if (serviceRefused) result.serviceRefused = true;
  const parcelZones = Array.isArray(details?.mpzp?.strefy) ? details.mpzp.strefy : [];
  const hasDescription = plans.some(plan => typeof plan?.zone === "string" && plan.zone.includes(" – "))
    || parcelZones.some(zone => typeof zone?.opis === "string" && zone.opis.trim());
  if (includeDrawing && !hasDescription) {
    const url = wrosipPlanInfoUrl(teryt, latlng);
    if (url) result.countyInfoUrl = url;
  }
  return result;
}
