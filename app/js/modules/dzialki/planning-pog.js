import { parcelContainsPoint } from "./egib.js";
import { loadRuPlanInfo } from "./planning-services.js";
import { planningCommune } from "./mpzp-local-sources.js";
import { cancelledAtPoint, cancelledInParcel, cancelledParts } from "./pog-cancelled.js";
import { actLayer, isCancelled, pogActs, polishToday, ruAct } from "./pog-acts.js";

// Published municipal datasets used when live services do not cover a status.
const MUNICIPAL_SNAPSHOTS = Object.freeze({
  "281803": {
    tytul: "Plan ogólny gminy Gołdap", nrUchwaly: "LIII/342/2026", dataUchwaly: "2026-11-24",
    dataPublikacji: "2026-12-02", wejscieWZycie: "2026-12-17",
    legalUrl: "https://edzienniki.olsztyn.uw.gov.pl/legalact/2026/4728",
    sourceUrl: "https://bip.goldap.pl/etap-8-uchwalony-plan-ogolny.html",
  },
});

const ZONES = {
  SW: ["wielofunkcyjna z zabudową mieszkaniową wielorodzinną", "#853d64"],
  SJ: ["wielofunkcyjna z zabudową mieszkaniową jednorodzinną", "#a46b32"],
  SZ: ["wielofunkcyjna z zabudową zagrodową", "#996d38"],
  SU: ["usługowa", "#b53049"],
  SH: ["handlu wielkopowierzchniowego", "#a42e75"],
  SP: ["gospodarcza", "#705a9a"],
  SR: ["produkcji rolniczej", "#b28a21"],
  SI: ["infrastrukturalna", "#497194"],
  SN: ["zieleni i rekreacji", "#31804f"],
  SC: ["cmentarzy", "#377a68"],
  SG: ["górnictwa", "#6e5445"],
  SO: ["otwarta", "#638541"],
  SK: ["komunikacyjna", "#5a6773"],
};

const SOURCE = "Oficjalny GML gminy (kopia opublikowanej uchwały)";
const PUBLISHED = Object.freeze({ source: "Oficjalny GML z Dziennika Urzędowego (załącznik do uchwały)", attribution: "Dane POG: Dziennik Urzędowy" });
const OPEN_DATE = { pogPending: "Uchwalony – oczekuje na wejście w życie", pogAdopted: "Po dacie wejścia w życie wskazanej w uchwale" };
const POG_MUNICIPAL_LAYER = new URL("../../../data/pog/", import.meta.url);

export function pogStatusLayer(value) {
  const name = String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}|[\s_-]/gu, "");
  if (name.endsWith("/adoption") || ["wtrakcieprzyjmowania", "adoption"].includes(name)) return "pogPending";
  if (name.endsWith("/elaboration") || ["wopracowaniu", "elaboration"].includes(name)) return "pogDraftRu";
  if (name.endsWith("/legalforce") || ["prawniewiazacylubrealizowany", "prawniewiazacy", "legalforce"].includes(name)) return "pogAdopted";
  return null;
}

// Zapis kopii: współrzędne to przyrosty liczb całkowitych, a powtarzające się profile stref są w jednej liście.
export function readPogZones(data) {
  if (data?.v !== 1 || !(data.q > 0) || !Array.isArray(data.p) || !Array.isArray(data.f)) throw new Error("Nieprawidłowe dane stref POG.");
  const shape = polygons => {
    const bbox = [Infinity, Infinity, -Infinity, -Infinity];
    const coordinates = polygons.map(rings => rings.map(steps => {
      const ring = [];
      for (let i = 0, x = 0, y = 0; i < steps.length; i += 2) {
        x += steps[i]; y += steps[i + 1];
        const point = [x / data.q, y / data.q];
        ring.push(point);
        bbox[0] = Math.min(bbox[0], point[0]); bbox[1] = Math.min(bbox[1], point[1]);
        bbox[2] = Math.max(bbox[2], point[0]); bbox[3] = Math.max(bbox[3], point[1]);
      }
      return ring;
    }));
    return { bbox, geometry: { type: "MultiPolygon", coordinates } };
  };
  return {
    features: data.f.map(([{ profilPodstawowy, profilDodatkowy, ...properties }, polygons]) => ({ type: "Feature",
      properties: { ...properties, profilPodstawowy: data.p[profilPodstawowy], profilDodatkowy: data.p[profilDodatkowy] }, ...shape(polygons) })),
    infill: data.i?.map(([oznaczenie, polygons]) => ({ oznaczenie, ...shape(polygons) })),
  };
}

export function createMunicipalPogSnapshots({ fetchImpl = globalThis.fetch, signal, today = polishToday, sources = MUNICIPAL_SNAPSHOTS,
  acts = teryt => pogActs(teryt, { fetchImpl }) } = {}) {
  const cache = new Map();
  async function published(teryt) {
    const { act, zones } = await acts(teryt);
    return act && zones && !isCancelled(act) ? { ...act, ...PUBLISHED } : null;
  }
  return async function read(teryt, layerId) {
    if (layerId === "pogDraftRu" || !teryt) return null;
    const code = planningCommune(teryt), day = today();
    const source = Object.hasOwn(sources, code) ? sources[code] : await published(code);
    if (!source || layerId !== actLayer(source, day)) return null;
    if (!cache.has(code)) {
      const job = (async () => {
        const url = new URL(code + ".json.gz", POG_MUNICIPAL_LAYER);
        const response = await fetchImpl(url.href, { method: "GET", signal, redirect: "error" });
        if (!response.ok || !response.body) throw new Error("Nie udało się odczytać kopii GML gminy.");
        return readPogZones(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json());
      })().catch(error => {
        cache.delete(code);
        throw error;
      });
      cache.set(code, job);
    }
    const { source: name = SOURCE, attribution, ...details } = source;
    return { ...await cache.get(code), plan: { ...details, status: OPEN_DATE[layerId] }, source: name, attribution };
  };
}

export function zonesInPogBounds(snapshot, [west, south, east, north]) {
  return snapshot.features.filter(({ bbox: [left, bottom, right, top] }) => left <= east && right >= west && bottom <= north && top >= south);
}

export function municipalPogAt(snapshot, { lat, lng }) {
  if (!snapshot) return null;
  const at = features => zonesInPogBounds({ features }, [lng, lat, lng, lat]).filter(feature => parcelContainsPoint(feature.geometry, { lat, lng }));
  const zones = at(snapshot.features).map(({ properties }) => ({
    ...properties, nazwa: ZONES[properties.symbol] ? "Strefa " + ZONES[properties.symbol][0] : undefined,
    maksUdzialPowierzchniZabudowy: percent(properties.maksUdzialPowierzchniZabudowy),
    maksWysokoscZabudowy: properties.maksWysokoscZabudowy ? properties.maksWysokoscZabudowy + " m" : undefined,
    minUdzialPowierzchniBiologicznieCzynnej: percent(properties.minUdzialPowierzchniBiologicznieCzynnej),
  }));
  return zones.length ? { plan: snapshot.plan, zones, source: snapshot.source,
    ...(snapshot.infill ? { infill: at(snapshot.infill).map(area => area.oznaczenie) } : {}) } : null;
}

function percent(value) {
  return value == null ? undefined : value + "%";
}

export function municipalPogStyle(feature, layerId) {
  const color = ZONES[feature.properties.symbol]?.[1] ?? "#526c78";
  return { color, weight: 1.5, fillColor: color, fillOpacity: 0.3, dashArray: layerId === "pogPending" ? "5 3" : null };
}

// Dopisuje do planu uchwałę i datę wejścia w życie. Rejestr podaje w opisie punktu tylko datę wersji danych.
export async function withAct(result, layerId, { act, signal, fetchImpl, today = polishToday() }) {
  if (!["pogAdopted", "pogPending"].includes(layerId)) return result;
  const { plan } = result;
  if (plan?.wejscieWZycie) {
    // Numer i odnośnik uzupełniamy tylko wtedy, gdy wykaz mówi o tej samej uchwale.
    if (act?.wejscieWZycie !== plan.wejscieWZycie) return act?.uniewaznienie ? { ...result, plan: { ...plan, uniewaznienie: act.uniewaznienie } } : result;
    return { ...result, plan: { ...act, ...Object.fromEntries(Object.entries(plan).filter(([, value]) => value)) } };
  }
  if (act) {
    const { tytul, ...details } = act;
    const late = layerId === "pogPending" && details.wejscieWZycie && details.wejscieWZycie <= today;
    if (plan) return { ...result, plan: { ...plan, ...details,
      ...(late ? { uwagaStatusu: "Według uchwały plan już wszedł w życie, a źródło nadal podaje status „w trakcie przyjmowania”." } : {}) } };
    if (actLayer(act, today) !== layerId) return result;
    return { ...result, plan: { tytul, ...details, status: isCancelled(act) ? "Stwierdzono nieważność uchwały" : OPEN_DATE[layerId] }, actOnly: !result.zones?.length };
  }
  if (!plan?.id) return result;
  const found = await ruAct(plan.id, { signal, fetchImpl }).catch(() => { signal?.throwIfAborted(); return null; });
  return found ? { ...result, plan: { ...plan, ...found } } : result;
}

// Gdy unieważniono część planu, sprawdza, czy obejmuje ona wskazane miejsce albo działkę.
async function withCancelledPart(result, point, parcel, options) {
  const cancelled = result.plan?.uniewaznienie;
  if (cancelled?.zakres !== "część" || !cancelled.teryt) return result;
  const parts = await cancelledParts(cancelled.teryt, readPogZones, options).catch(() => null);
  options.signal?.throwIfAborted();
  if (!parts) return result; // Zostaje opis całej unieważnionej części i odnośnik do dokumentu.
  const here = cancelledAtPoint(parts, point);
  const mark = name => here.names.includes(name);
  return { ...result, zones: result.zones.map(zone => mark(zone.oznaczenie) ? { ...zone, uniewazniona: true } : zone),
    ...(result.infill ? { infill: result.infill.map(name => mark(name) ? name + " (unieważniony)" : name) } : {}),
    plan: { ...result.plan, uniewaznienie: { ...cancelled, tutaj: parcel ? cancelledInParcel(parts, parcel) : here, miejsce: parcel ? "parcel" : "point" } } };
}

export async function pogDetails(layerId, point, { parcel, ...options }) {
  return withCancelledPart(await pogDetailsWithAct(layerId, point, options), point, parcel, options);
}

async function pogDetailsWithAct(layerId, point, { acts = () => null, ...options }) {
  const { signal } = options;
  const [found, act] = await Promise.all([
    pogZones(layerId, point, options).catch(error => { signal.throwIfAborted(); return { error }; }),
    Promise.resolve().then(acts).catch(() => null),
  ]);
  signal.throwIfAborted();
  if (!found.error) return withAct(found, layerId, { ...options, act });
  const result = await withAct({ zones: [], plan: null, incomplete: true }, layerId, { ...options, act });
  if (!result.plan) throw found.error;
  return result;
}

async function pogZones(layerId, point, { signal, fetchImpl, municipal, snapshot }) {
  signal.throwIfAborted();
  let municipalFailed = false;
  const [national, local] = await Promise.all([
    loadRuPlanInfo("pog", point, { signal, fetchImpl, layerId, timeout: 8500 })
      .then(data => ({ ...data, source: data.zones.length || data.plan ? "Rejestr Urbanistyczny" : undefined }))
      .catch(error => { signal.throwIfAborted(); return { error }; }),
    Promise.resolve().then(snapshot).catch(() => { municipalFailed = true; return null; }),
  ]);
  signal.throwIfAborted();
  if (national.zones?.length) {
    const { plan } = national;
    const known = local?.plan;
    const localDate = plan?.wersjaOd?.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
    const samePlan = known && plan?.tytul?.trim().localeCompare(known.tytul, "pl", { sensitivity: "base" }) === 0
      && (plan.nrUchwaly ? plan.nrUchwaly === known.nrUchwaly : plan.wersjaOd && localDate === known.dataUchwaly)
      && national.zones.some(zone => local.zones.some(match => match.oznaczenie === zone.oznaczenie));
    if (samePlan) {
      const provided = Object.fromEntries(Object.entries(plan).filter(([, value]) => value));
      return { ...national, plan: { ...known, ...provided }, source: "Rejestr Urbanistyczny i opublikowana uchwała" };
    }
    return national;
  }
  if (local?.zones.length) return local;
  const fallback = await Promise.resolve().then(municipal).catch(() => { signal.throwIfAborted(); municipalFailed = true; return null; });
  if (fallback) return fallback; // Gotowy wynik z usługi gminy zastępuje nieodczytaną kopię.
  if (national.plan) return { ...national, incomplete: municipalFailed };
  if (national.error) throw national.error;
  return { zones: [], plan: null, incomplete: municipalFailed };
}
