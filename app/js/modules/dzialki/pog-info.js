// Plan ogólny w jednym punkcie: usługa gminy oraz zebrane informacje do raportu PDF.
import { plainText } from "./mpzp-point-info.js";
import { communesAt } from "./mpzp-municipal.js";
import { planningCommune } from "./mpzp-local-sources.js";
import { buildDraftZoneInfoUrl, IGEOMAP_POG_BASE, parseDraftZoneInfo, planningRequest } from "./planning-services.js";
import { createMunicipalPogSnapshots, municipalPogAt, pogDetails, pogStatusLayer } from "./planning-pog.js";
import { cancelledText, isCancelled, noZoneText, pogActs, polishToday } from "./pog-acts.js";
import { cancelledHereText } from "./pog-cancelled.js";
import { loadPlanningProjection } from "./planning-projection.js";

const LAYERS = "app.StrefaPlanistyczna,app.AktPlanowaniaPrzestrzennego.POG,app.ObszarUzupelnieniaZabudowy";
export function buildIgeomapPogUrl(teryt, [east, north]) {
  if (!/^\d{6}$/.test(teryt ?? "") || ![east, north].every(Number.isFinite)) throw new TypeError("Nieprawidłowy punkt lub kod gminy.");
  return IGEOMAP_POG_BASE + teryt + "?" + new URLSearchParams({
    SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo", LAYERS, QUERY_LAYERS: LAYERS, STYLES: ",,", SRS: "EPSG:2180",
    BBOX: [east - 10, north - 10, east + 10, north + 10].map(value => value.toFixed(2)).join(","),
    WIDTH: "101", HEIGHT: "101", X: "50", Y: "50", INFO_FORMAT: "text/html", FORMAT: "image/png", FEATURE_COUNT: "8",
  });
}

// Usługa podaje pod nagłówkiem aktu, strefy i obszaru po jednej tabeli „nazwa pola – wartość”.
export function parseIgeomapPog(html) {
  if (/ServiceException|msLoadMap|MapServer Message/i.test(html)) throw new Error("Błąd gminnego WMS.");
  const plans = [], zones = [], infill = [];
  let section = "";
  for (const [, , heading, table] of html.matchAll(/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>|<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    if (heading !== undefined) { section = plainText(heading).toLowerCase(); continue; }
    const fields = new Map([...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map(([, name, value]) => [plainText(name), plainText(value).replace(/\s+/g, " ")]));
    const get = name => fields.get(name) || undefined;
    if (/^akt planowania/.test(section)) {
      const legalUrl = get("Link Dz.Urz.");
      if (get("Tytuł")) plans.push({ tytul: get("Tytuł"), status: get("Status"), wersjaOd: get("Obowiązuje od"), nrUchwaly: get("Uchwała"),
        dataUchwaly: get("Data uchwały"), dataPublikacji: get("Data publikacji"), wejscieWZycie: get("Data wejścia w życie"),
        legalUrl: legalUrl?.startsWith("https://") ? legalUrl : undefined });
    } else if (/^stref/.test(section) && get("Oznaczenie")) {
      zones.push({ oznaczenie: get("Oznaczenie"), nazwa: get("Nazwa"), profilPodstawowy: get("Profil podstawowy"), profilDodatkowy: get("Profil dodatkowy"),
        maksNadziemnaIntensywnoscZabudowy: get("Maks. nadziemna intensywność zabudowy"), maksUdzialPowierzchniZabudowy: get("Maks. udział pow. zabudowy"),
        maksWysokoscZabudowy: get("Maks. wysokość zabudowy"), minUdzialPowierzchniBiologicznieCzynnej: get("Min. udział pow. biologicznie czynnej") });
    } else if (/^obszar uzupełnienia/.test(section) && get("Oznaczenie")) infill.push(get("Oznaczenie"));
  }
  return { plan: plans[0] ?? null, zones, infill };
}

export async function igeomapPog(teryt, latlng, { signal, fetchImpl, loadProjection = loadPlanningProjection }) {
  const project = await loadProjection();
  signal?.throwIfAborted();
  const html = await planningRequest(buildIgeomapPogUrl(teryt, project([latlng.lng, latlng.lat])), { signal, fetchImpl, format: "text" })
    .catch(error => { if (error.status === 404) return ""; throw error; });
  const data = parseIgeomapPog(html);
  if (!data.plan && !data.zones.length) return null;
  return { ...data, layerId: pogStatusLayer(data.plan?.status), source: "Usługa gminy (iGeoMap)" };
}

// Miasta z własną usługą planu ogólnego, których plan nie jest (Wrocław) lub nie zawsze jest (Gdynia) w Rejestrze.
export const CITY_POG = Object.freeze({
  "026401": { name: "Wrocław", endpoint: "https://gis.um.wroc.pl/portal_srv/services/app_pog_wroclaw/MapServer/WMSServer", drawing: "app.StrefaPlanistyczna",
    layers: "app.StrefaPlanistyczna,app.ObszarUzupelnieniaZabudowy,app.AktPlanowaniaPrzestrzennego.POG" },
  "226201": { name: "Gdynia", endpoint: "https://geo.bppmg.pl/server/services/POG/ZbiorDanychPrzestrzennychPOG/MapServer/WMSServer", drawing: "0", layers: "0,1,2,3" },
});

export function buildCityPogUrl({ endpoint, layers }, { lat, lng }) {
  if (![lat, lng].every(Number.isFinite)) throw new TypeError("Nieprawidłowy punkt mapy.");
  const delta = 0.00005;
  return endpoint + "?" + new URLSearchParams({
    SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetFeatureInfo", LAYERS: layers, QUERY_LAYERS: layers, STYLES: "", CRS: "EPSG:4326",
    BBOX: [lat - delta, lng - delta, lat + delta, lng + delta].map(value => value.toFixed(8)).join(","),
    WIDTH: "101", HEIGHT: "101", I: "50", J: "50", FORMAT: "image/png", INFO_FORMAT: "text/xml", FEATURE_COUNT: "10",
  });
}

export function parseCityPog(xml, name) {
  if (!/<FeatureInfoResponse\b/.test(xml)) throw new Error("Nieprawidłowa odpowiedź usługi miasta.");
  const zones = [], infill = [];
  let plan = null, status;
  for (const [, attributes] of xml.matchAll(/<FIELDS\s([^>]*)>/g)) {
    const fields = new Map([...attributes.matchAll(/([\w.]+)="([^"]*)"/g)].map(([, key, value]) => [key.toLowerCase(), plainText(value)]));
    const get = (...names) => names.map(key => fields.get(key)).find(value => value && value !== "Null");
    const symbol = get("oznaczenie") ?? "";
    if (/^\d+S[A-Z]$/.test(symbol)) {
      const percent = value => value && value + "%";
      zones.push({ oznaczenie: symbol, nazwa: get("nazwa"), profilPodstawowy: get("profilpodstawowy"), profilDodatkowy: get("profildodatkowy"),
        maksNadziemnaIntensywnoscZabudowy: get("maksnadziemnaintensywnosczabudowy", "maksymalnanadziemnaintensywnosc"),
        maksUdzialPowierzchniZabudowy: percent(get("maksudzialpowierzchnizabudowy", "maksymalnyudzialpowierzchnizabudowy")),
        maksWysokoscZabudowy: get("makswysokosczabudowy", "maksymalnawysokosczabudowy") && get("makswysokosczabudowy", "maksymalnawysokosczabudowy") + " m",
        minUdzialPowierzchniBiologicznieCzynnej: percent(get("minudzialpowierzchnibiologicznieczynnej", "minimalnyudzialpowierzchnibiologicznieczynnej")) });
      status ??= get("status");
    } else if (/OUZ$/.test(symbol)) infill.push(symbol);
    else if (get("tytul")) plan = { tytul: get("tytul"), status: get("status"), wersjaOd: get("obowiazujeod") };
  }
  if (!plan && zones.length) plan = { tytul: "Plan ogólny – " + name };
  // Wrocław podaje status przy strefach, a nie przy samym akcie.
  if (plan) plan.status ??= status;
  return { plan, zones, infill };
}

async function cityPog(source, latlng, { signal, fetchImpl }) {
  const data = parseCityPog(await planningRequest(buildCityPogUrl(source, latlng), { signal, fetchImpl, format: "text" }), source.name);
  if (!data.plan && !data.zones.length) return null;
  return { ...data, layerId: pogStatusLayer(data.plan?.status), source: "Usługa miasta – " + source.name, city: source };
}

// Usługa gminy znana z rejestru usług. undefined oznacza, że trzeba jeszcze zapytać e-mapę,
// a null, że usługa nie ma planu albo jego strefy są już w kopii GML.
export async function municipalPogInfo(teryt, latlng, options) {
  const code = planningCommune(teryt);
  if (Object.hasOwn(CITY_POG, code)) return cityPog(CITY_POG[code], latlng, options);
  const { igeomap, zones } = await pogActs(code, options).catch(() => { options.signal?.throwIfAborted(); return {}; });
  if (zones) return null;
  return igeomap ? igeomapPog(code, latlng, options) : undefined;
}

export function draftZoneUrlAt({ lat, lng }) {
  const r = 6378137, x = r * lng * Math.PI / 180, y = r * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  return buildDraftZoneInfoUrl({ bbox: [x - 50, y - 50, x + 50, y + 50], size: { x: 101, y: 101 }, pixel: { x: 50, y: 50 } });
}

let sharedSnapshots;
// Trzy statusy są zbierane osobno, żeby projekt nigdy nie wyglądał jak plan obowiązujący.
export async function loadPogReport(latlng, parcelId, { signal, fetchImpl = globalThis.fetch, loadProjection, DOMParser = globalThis.DOMParser, readSnapshot, geometry } = {}) {
  signal ??= new AbortController().signal;
  const options = { signal, fetchImpl };
  let teryt = /^\d{6}_/.test(parcelId ?? "") ? planningCommune(parcelId.slice(0, 6)) : null;
  if (!teryt) {
    const codes = await communesAt({ x: latlng.lng, y: latlng.lat }, 4326, url => planningRequest(url, options)).catch(() => { signal.throwIfAborted(); return []; });
    if (codes.length === 1) teryt = planningCommune(codes[0]);
  }
  let actsTask, localTask;
  const acts = () => actsTask ??= pogActs(teryt, options);
  const local = () => localTask ??= teryt ? municipalPogInfo(teryt, latlng, { ...options, loadProjection }) : null;
  const snapshots = readSnapshot ?? (sharedSnapshots ??= createMunicipalPogSnapshots());
  const read = layerId => pogDetails(layerId, latlng, { ...options, parcel: geometry,
    acts: async () => (await acts()).act,
    snapshot: async () => municipalPogAt(await snapshots(teryt, layerId), latlng),
    municipal: async () => { const data = await local(); return data?.layerId === layerId ? data : null; },
  }).catch(() => { signal.throwIfAborted(); return { zones: [], plan: null, incomplete: true }; });
  const [adopted, pending, draft] = await Promise.all(["pogAdopted", "pogPending", "pogDraftRu"].map(read));
  const known = item => Boolean(item.plan || item.zones.length);
  const result = { adopted, pending, draft, draftZones: [], incomplete: [adopted, pending, draft].some(item => item.incomplete) };
  if (![adopted, pending, draft].some(known) && DOMParser) {
    try {
      result.draftZones = parseDraftZoneInfo(await planningRequest(draftZoneUrlAt(latlng), { ...options, format: "text", timeout: 8500 }), DOMParser);
    } catch { signal.throwIfAborted(); result.incomplete = true; }
  }
  return result;
}

const LIMITS = [["maksWysokoscZabudowy", "maks. wysokość zabudowy"], ["maksNadziemnaIntensywnoscZabudowy", "maks. intensywność zabudowy"],
  ["maksUdzialPowierzchniZabudowy", "maks. udział powierzchni zabudowy"], ["minUdzialPowierzchniBiologicznieCzynnej", "min. powierzchnia biologicznie czynna"]];
const joined = (...parts) => parts.filter(Boolean).join(" · ");
function planLines(label, { plan, zones, infill, actOnly, source }, draft = false) {
  if (!plan && !zones.length) return [];
  const cancelled = plan?.uniewaznienie;
  const lines = [(isCancelled(plan) ? "UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI" : label) + ": " + joined(plan?.tytul || "plan ogólny gminy", plan?.nrUchwaly && "uchwała " + plan.nrUchwaly, plan?.dataUchwaly && "z dnia " + plan.dataUchwaly)];
  if (cancelled?.tutaj) lines.push(cancelledHereText(cancelled.tutaj, cancelled.miejsce));
  if (cancelled) lines.push("UWAGA: " + cancelledText(cancelled));
  if (plan?.wejscieWZycie) lines.push((isCancelled(plan) ? "Wejście w życie wg uchwały: " : "Wejście w życie: ") + joined(plan.wejscieWZycie, plan.dataPublikacji && "ogłoszenie " + plan.dataPublikacji));
  else if (plan && !draft) lines.push("Data wejścia w życie: źródła jej nie podały" + (plan.wersjaOd ? " (wersja danych od " + plan.wersjaOd + ")" : ""));
  if (plan?.uwagaDaty) lines.push(plan.uwagaDaty);
  if (plan?.uwagaStatusu) lines.push(plan.uwagaStatusu);
  for (const zone of zones) lines.push((zone.uniewazniona ? "UNIEWAŻNIONA strefa " : "Strefa ") + joined([zone.oznaczenie, zone.nazwa?.toLocaleLowerCase("pl")].filter(Boolean).join(" – "),
    ...LIMITS.map(([key, name]) => /\d/.test(zone[key] ?? "") && name + " " + String(zone[key]).trim())));
  if (infill?.length) lines.push("Obszar uzupełnienia zabudowy: " + infill.join(", "));
  else if (infill && zones.length) lines.push("Obszar uzupełnienia zabudowy: źródło nie wskazało go w tym punkcie");
  if (actOnly) lines.push(noZoneText(plan) ?? "Strefa dla tego punktu nie jest dostępna w sprawdzonych źródłach.");
  if (source && !actOnly) lines.push("Źródło: " + source);
  return lines;
}

export function pogReport(data, today = polishToday()) {
  // Rejestr bywa opóźniony: ta sama strefa może być w nim jeszcze „w trakcie przyjmowania”, gdy gmina podaje już plan obowiązujący.
  const repeated = !data.pending.plan && data.pending.zones.length && data.pending.zones.every(zone => data.adopted.zones.some(other => other.oznaczenie === zone.oznaczenie));
  const waiting = data.pending.plan?.wejscieWZycie > today ? "UCHWALONY – jeszcze nie obowiązuje" : "UCHWALONY LUB W TRAKCIE PRZYJMOWANIA – sprawdź datę wejścia w życie";
  const lines = [...planLines("UCHWALONY", data.adopted), ...planLines(waiting, repeated ? { zones: [], plan: null } : data.pending),
    ...planLines("PROJEKT – nie obowiązuje", data.draft, true)];
  for (const zone of data.draftZones) lines.push("PROJEKT – nie obowiązuje: " + [zone.Oznaczenie || zone.Symbol, zone.Nazwa].filter(Boolean).join(" – ") + " · Źródło: GUGiK");
  const notices = [];
  if (data.incomplete) notices.push("Część informacji o planie ogólnym jest niedostępna.");
  else if (!lines.length) notices.push("Sprawdzone źródła nie podały planu ogólnego dla tej działki. Nie oznacza to, że gmina go nie ma.");
  return { text: lines.join("\n"), notices };
}
