// Plan ogólny w jednym punkcie: usługa gminy oraz zebrane informacje do raportu PDF.
import { plainText } from "./mpzp-point-info.js";
import { communesAt, registryUrl } from "./mpzp-municipal.js";
import { planningCommune } from "./mpzp-local-sources.js";
import { buildDraftZoneInfoUrl, IGEOMAP_POG_BASE, parseDraftZoneInfo, planningRequest } from "./planning-services.js";
import { pogDetails, pogStatusLayer } from "./planning-pog.js";
import { EDGE, isEdge, isFragment, limitText, parcelPogAreas, percent, squareMetres } from "./pog-parcel.js";
import { cancelledText, isCancelled, polishToday, titleText } from "./pog-acts.js";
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

export async function igeomapPog(teryt, latlng, { signal, fetchImpl, retryDelay, loadProjection = loadPlanningProjection }) {
  const project = await loadProjection();
  signal?.throwIfAborted();
  const html = await planningRequest(buildIgeomapPogUrl(teryt, project([latlng.lng, latlng.lat])), { signal, fetchImpl, retryDelay, format: "text" })
    .catch(error => { if (error.status === 404) return ""; throw error; });
  const data = parseIgeomapPog(html);
  if (!data.plan && !data.zones.length) return null;
  return { ...data, layerId: pogStatusLayer(data.plan?.status), source: "Usługa gminy (iGeoMap)", service: "igeomap" };
}

// Miasta z własną usługą planu ogólnego, których plan nie jest (Wrocław) lub nie zawsze jest (Gdynia) w Rejestrze.
export const CITY_POG = Object.freeze({
  "026401": { name: "Wrocław", endpoint: "https://gis.um.wroc.pl/portal_srv/services/app_pog_wroclaw/MapServer/WMSServer", drawing: "app.StrefaPlanistyczna",
    layers: "app.StrefaPlanistyczna,app.ObszarUzupelnieniaZabudowy,app.AktPlanowaniaPrzestrzennego.POG",
    query: { StrefaPlanistyczna: "https://gis.um.wroc.pl/portal_srv/rest/services/app_pog_wroclaw/MapServer/32/query",
      ObszarUzupelnieniaZabudowy: "https://gis.um.wroc.pl/portal_srv/rest/services/app_pog_wroclaw/MapServer/34/query" } },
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

async function cityPog(source, latlng, { signal, fetchImpl, retryDelay }) {
  const data = parseCityPog(await planningRequest(buildCityPogUrl(source, latlng), { signal, fetchImpl, retryDelay, format: "text" }), source.name);
  if (!data.plan && !data.zones.length) return null;
  return { ...data, layerId: pogStatusLayer(data.plan?.status), source: "Usługa miasta – " + source.name, city: source };
}

const registries = new WeakMap();
// Państwowy spis usług (EZiUDP) mówi, czy plan gminy udostępnia iGeoMap. Odpowiedź jest wspólna dla mapy, okienka i raportu.
function igeomapListed(code, fetchImpl = globalThis.fetch, retryDelay) {
  if (!registries.has(fetchImpl)) registries.set(fetchImpl, new Map());
  const cache = registries.get(fetchImpl);
  if (!cache.has(code)) {
    const job = planningRequest(registryUrl(code, "POG"), { fetchImpl, retryDelay }).then(({ data }) => {
      if (!Array.isArray(data)) throw new Error("Nieprawidłowa odpowiedź spisu usług.");
      return data.some(row => row.teryt?.split("_")[0] === code && /POG/.test(row.zbior ?? "")
        && row.uslugi?.przegladania?.some(address => String(address).includes(new URL(IGEOMAP_POG_BASE).host + new URL(IGEOMAP_POG_BASE).pathname + code)));
    });
    cache.set(code, job);
    job.catch(() => cache.delete(code));
  }
  return cache.get(code);
}

// undefined oznacza, że spis nie wskazał iGeoMap i trzeba jeszcze zapytać e-mapę.
export async function municipalPogInfo(teryt, latlng, options) {
  const code = planningCommune(teryt);
  if (Object.hasOwn(CITY_POG, code)) return cityPog(CITY_POG[code], latlng, options);
  const listed = await igeomapListed(code, options.fetchImpl, options.retryDelay);
  options.signal?.throwIfAborted();
  return listed ? igeomapPog(code, latlng, options) : undefined;
}

export function draftZoneUrlAt({ lat, lng }) {
  const r = 6378137, x = r * lng * Math.PI / 180, y = r * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  return buildDraftZoneInfoUrl({ bbox: [x - 50, y - 50, x + 50, y + 50], size: { x: 101, y: 101 }, pixel: { x: 50, y: 50 } });
}

// Null oznacza, że źródło nie podaje granic stref i zostaje odczyt w jednym punkcie.
async function withZones(result, layerId, areas) {
  const found = await areas(result, layerId);
  return found && { ...result, zones: found.zones, infill: found.infill ?? result.infill, wholeParcel: true, wholeInfill: Boolean(found.infill) };
}

// Strefa z klikniętego punktu zachowuje swój opis, a granice dodają udział i pozostałe strefy na działce.
export async function addParcelZones(result, layerId, areas) {
  if (!result.plan && !result.zones.length) return null;
  const whole = areas ? await withZones(result, layerId, areas).catch(() => null) : null;
  if (!whole) return { ...result, wholeParcel: false };
  return { ...whole, zones: whole.zones.map(zone => {
    const read = result.zones.find(item => item.oznaczenie === zone.oznaczenie);
    return { ...zone, ...Object.fromEntries(Object.entries(read ?? {}).filter(([, value]) => value)), atPoint: Boolean(read) && result.zones.length === 1 };
  }) };
}

// Trzy statusy są zbierane osobno, żeby projekt nigdy nie wyglądał jak plan obowiązujący.
export async function loadPogReport(latlng, parcelId, { signal, fetchImpl = globalThis.fetch, loadProjection, DOMParser = globalThis.DOMParser, geometry, retryDelay = 3000 } = {}) {
  signal ??= new AbortController().signal;
  const options = { signal, fetchImpl, retryDelay };
  let teryt = /^\d{6}_/.test(parcelId ?? "") ? planningCommune(parcelId.slice(0, 6)) : null;
  if (!teryt) {
    const codes = await communesAt({ x: latlng.lng, y: latlng.lat }, 4326, url => planningRequest(url, options)).catch(() => { signal.throwIfAborted(); return []; });
    if (codes.length === 1) teryt = planningCommune(codes[0]);
  }
  let localTask;
  const local = () => localTask ??= teryt ? municipalPogInfo(teryt, latlng, { ...options, loadProjection }) : null;
  const shared = { ...options, geometry, loadProjection, requests: new Map() };
  const read = layerId => pogDetails(layerId, latlng, { ...shared,
    municipal: async () => { const data = await local(); return data?.layerId === layerId ? data : null; },
  }).catch(() => { signal.throwIfAborted(); return { zones: [], plan: null, incomplete: true }; });
  const areas = geometry ? parcelPogAreas({ ...shared, teryt }) : null;
  // Bez granic stref zostaje odczyt w jednym punkcie, a raport to zaznacza.
  const readParcel = async layerId => {
    const result = await read(layerId);
    if (!areas || !(result.plan || result.zones.length)) return result;
    return await withZones(result, layerId, areas).catch(() => { signal.throwIfAborted(); return null; }) ?? result;
  };
  const [adopted, pending, draft] = await Promise.all(["pogAdopted", "pogPending", "pogDraftRu"].map(readParcel));
  const known = item => Boolean(item.plan || item.zones.length);
  // Sam projekt w raporcie sugerowałby, że gmina nie ma uchwalonego planu, choć nie udało się tego sprawdzić.
  const unchecked = [adopted, pending].some(item => item.incomplete) && ![adopted, pending, draft].some(known);
  const result = { adopted, pending, draft, draftZones: [], unchecked, incomplete: [adopted, pending, draft].some(item => item.incomplete) };
  if (!unchecked && ![adopted, pending, draft].some(known) && DOMParser) {
    try {
      result.draftZones = parseDraftZoneInfo(await planningRequest(draftZoneUrlAt(latlng), { ...options, format: "text", timeout: 8500 }), DOMParser);
    } catch { signal.throwIfAborted(); result.incomplete = true; }
  }
  return result;
}

const LIMITS = [["maksWysokoscZabudowy", "maks. wysokość zabudowy"], ["maksNadziemnaIntensywnoscZabudowy", "maks. intensywność zabudowy"],
  ["maksUdzialPowierzchniZabudowy", "maks. udział powierzchni zabudowy"], ["minUdzialPowierzchniBiologicznieCzynnej", "min. powierzchnia biologicznie czynna"]];
const joined = (...parts) => parts.filter(Boolean).join(" · ");
const ONE_POINT = "odczyt w jednym punkcie działki";
// Fragment od 100 m² bywa wielkości działki budowlanej, więc ma ten sam opis co większa strefa.
export const zoneShare = (item, zones) => isFragment(item) ? "mały fragment, " + squareMetres(item.obszar) + " (poniżej 1% działki)"
  : percent(item.udzial).replace(/^cała/, zones.some(isFragment) ? "prawie cała" : "cała");
const edgeLine = (label, items) => items.length ? [label + ": " + items.map(item => item.oznaczenie + (item.obszar ? " – " + squareMetres(item.obszar) : "")).join(", ")
  + " (poniżej 1% działki, może wynikać z niedokładności granic)"] : [];
export function infillLines({ zones, infill, wholeInfill }) {
  if (!infill || !infill.length && !zones.length) return [];
  const label = "Obszar uzupełnienia zabudowy";
  if (!wholeInfill) return [label + ": " + (infill.length ? joined(infill.join(", "), ONE_POINT) : "źródło nie wskazało go w tym punkcie")];
  const main = infill.filter(item => !isEdge(item));
  return [label + ": " + (main.map(item => item.oznaczenie + " (" + (isFragment(item) ? squareMetres(item.obszar) + ", poniżej 1% działki" : percent(item.udzial)) + ")").join(", ") || "źródło nie wskazało go na działce"),
    ...edgeLine("Styk z obszarem uzupełnienia zabudowy", infill.filter(isEdge))];
}
export function zoneNotes(zones) {
  const missing = 1 - zones.reduce((sum, item) => sum + item.udzial, 0);
  return [...edgeLine("Styk ze strefami", zones.filter(isEdge)),
    ...(missing >= EDGE ? ["Pozostała część (" + percent(missing) + "): źródło nie podaje strefy"] : [])];
}
function zoneLines({ zones, infill, wholeParcel, wholeInfill }) {
  const lines = [];
  for (const zone of wholeParcel ? zones.filter(item => !isEdge(item)) : zones) lines.push("Strefa " + joined([zone.oznaczenie, zone.nazwa?.toLocaleLowerCase("pl")].filter(Boolean).join(" – "),
    wholeParcel ? zoneShare(zone, zones) : ONE_POINT,
    ...LIMITS.map(([key, name]) => /\d/.test(zone[key] ?? "") && name + " " + limitText(key, zone[key]))));
  if (wholeParcel) lines.push(...zoneNotes(zones));
  return [...lines, ...infillLines({ zones, infill, wholeInfill })];
}

// Dwa źródła mogą różnić się o kilka metrów, więc porównanie tego samego planu pomija powierzchnie małych fragmentów.
const withoutAreas = items => items?.filter(item => !(item.udzial <= 0.0005)).map(item => typeof item === "string" ? item : { ...item, obszar: undefined });
const zoneKey = item => zoneLines({ ...item, zones: withoutAreas(item.zones), infill: withoutAreas(item.infill) }).join("\n");

const ACT_FIELDS = ["nrUchwaly", "dataUchwaly", "dataPublikacji", "wejscieWZycie"];
const sameTitle = value => String(value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pl");
// Gmina i Rejestr bywają na różnym etapie tej samej uchwały. Jeden wpis powstaje tylko wtedy, gdy nic się w nich nie różni.
function mergedPlan(adopted, pending) {
  const [a, b] = [adopted.plan, pending.plan];
  if (!a || !b || a.uniewaznienie || b.uniewaznienie || !adopted.zones.length || sameTitle(a.tytul) !== sameTitle(b.tytul)) return null;
  if (ACT_FIELDS.some(key => a[key] && b[key] && a[key] !== b[key])) return null;
  if (zoneKey(adopted) !== zoneKey(pending)) return null;
  const filled = Object.fromEntries([...ACT_FIELDS, "uwagaDaty"].map(key => [key, a[key] || b[key]]));
  return { ...adopted, plan: { ...a, ...filled }, source: [...new Set([adopted.source, pending.source])].filter(Boolean).join(", ") };
}

// Inne źródło bywa opóźnione i pokazuje uchwalony plan jeszcze jako projekt. Projekt zmiany planu to osobny dokument.
function staleDraft({ adopted, pending, draft }) {
  if (!adopted.wholeParcel || !draft.wholeParcel || !draft.source || adopted.plan?.uniewaznienie) return false;
  if ([adopted, pending].some(item => item.source === draft.source) || /zmian/i.test(draft.plan?.tytul ?? "")) return false;
  return zoneKey(adopted) === zoneKey(draft);
}

function planLines(label, item, draft = false) {
  const { plan, zones, source } = item;
  if (!plan && !zones.length) return [];
  const cancelled = plan?.uniewaznienie;
  const lines = [(isCancelled(plan) ? "UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI" : label) + ": " + joined(titleText(plan?.tytul) || "plan ogólny gminy", plan?.nrUchwaly && "uchwała " + plan.nrUchwaly, plan?.dataUchwaly && "z dnia " + plan.dataUchwaly)];
  if (cancelled) lines.push("UWAGA: " + cancelledText(cancelled));
  if (plan?.wejscieWZycie) lines.push((isCancelled(plan) ? "Wejście w życie wg uchwały: " : "Wejście w życie: ") + joined(plan.wejscieWZycie, plan.dataPublikacji && "ogłoszenie " + plan.dataPublikacji));
  else if (plan && !draft) lines.push("Data wejścia w życie: źródła jej nie podały" + (plan.wersjaOd ? " (wersja danych od " + plan.wersjaOd + ")" : ""));
  if (plan?.uwagaDaty) lines.push(plan.uwagaDaty);
  if (plan?.uwagaStatusu) lines.push(plan.uwagaStatusu);
  lines.push(...zoneLines(item));
  if (plan && !zones.length) lines.push("Strefa dla tego punktu nie jest dostępna w sprawdzonych źródłach.");
  if (source) lines.push("Źródło: " + source);
  return lines;
}

export function pogReport(data, today = polishToday()) {
  // Rejestr bywa opóźniony: ta sama strefa może być w nim jeszcze „w trakcie przyjmowania”, gdy gmina podaje już plan obowiązujący.
  const repeated = !data.pending.plan && data.pending.zones.length && data.pending.zones.every(zone => data.adopted.zones.some(other => other.oznaczenie === zone.oznaczenie));
  const merged = mergedPlan(data.adopted, data.pending), adopted = merged ?? data.adopted;
  const label = (item, usual) => item.plan?.wejscieWZycie > today ? "UCHWALONY – jeszcze nie obowiązuje" : usual;
  const stale = staleDraft(data);
  const plans = [[...planLines(label(adopted, "UCHWALONY"), adopted), ...(stale ? [data.draft.source + " nadal oznacza ten plan jako projekt."] : [])],
    planLines(label(data.pending, "UCHWALONY LUB W TRAKCIE PRZYJMOWANIA – sprawdź datę wejścia w życie"), repeated || merged ? { zones: [], plan: null } : data.pending),
    planLines("PROJEKT – nie obowiązuje", stale ? { zones: [], plan: null } : data.draft, true)];
  const draftLines = [];
  for (const zone of data.draftZones) draftLines.push("PROJEKT – nie obowiązuje: " + [zone.Oznaczenie || zone.Symbol, zone.Nazwa].filter(Boolean).join(" – ") + " · " + ONE_POINT + " · Źródło: GUGiK");
  const blocks = [...plans, draftLines].filter(lines => lines.length);
  const notices = [];
  if (data.unchecked) notices.push("Nie udało się sprawdzić, czy gmina ma uchwalony plan ogólny. Dodaj tę działkę jeszcze raz za chwilę. Reszta raportu zostanie bez zmian.");
  else if (data.incomplete) notices.push("Część informacji o planie ogólnym jest niedostępna.");
  else if (!blocks.length) notices.push("Sprawdzone źródła nie podały planu ogólnego dla tej działki. Nie oznacza to, że gmina go nie ma.");
  else if (blocks[0][0].startsWith("PROJEKT")) notices.push("Źródła podały tylko projekt planu ogólnego. Gmina mogła już uchwalić plan, ale jeszcze go nie udostępnić. Sprawdź dziennik urzędowy.");
  const shown = [data.adopted, data.pending, data.draft].filter(item => item.zones.length);
  if (shown.some(item => !item.wholeParcel) || data.draftZones.length) {
    notices.push("Strefy planu ogólnego odczytano tylko w jednym punkcie działki. Sprawdź na mapie, czy działka nie leży w kilku strefach.");
  } else if (shown.some(item => !item.wholeInfill)) {
    notices.push("Obszar uzupełnienia zabudowy odczytano tylko w jednym punkcie działki.");
  }
  return { text: blocks.map(lines => lines.join("\n")).join("\n\n"), notices, incomplete: Boolean(data.incomplete) };
}
