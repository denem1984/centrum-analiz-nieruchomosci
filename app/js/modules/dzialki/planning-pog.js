import { parcelContainsPoint } from "./egib.js";
import { loadRuPlanInfo } from "./planning-services.js";
import { actLayer, isCancelled, polishToday, ruAct } from "./pog-acts.js";

// Miasta, których plan jest tylko w GML ogłoszonym razem z uchwałą.
const published = (tytul, nrUchwaly, dataUchwaly, dataPublikacji, wejscieWZycie, legalUrl) => Object.freeze({
  tytul, nrUchwaly, dataUchwaly, dataPublikacji, wejscieWZycie, legalUrl,
  source: "Oficjalny GML z Dziennika Urzędowego (załącznik do uchwały)", attribution: "Dane POG: Dziennik Urzędowy",
});

// Published municipal datasets used when live services do not cover a status.
const MUNICIPAL_SNAPSHOTS = Object.freeze({
  "281803": {
    tytul: "Plan ogólny gminy Gołdap", nrUchwaly: "LIII/342/2026", dataUchwaly: "2026-11-24",
    dataPublikacji: "2026-12-02", wejscieWZycie: "2026-12-17",
    legalUrl: "https://edzienniki.olsztyn.uw.gov.pl/legalact/2026/4728",
    sourceUrl: "https://bip.goldap.pl/etap-8-uchwalony-plan-ogolny.html",
  },
  "226401": published("Plan ogólny miasta Sopotu", "XXIV/300/2026", "2026-07-23", "2026-08-04", "2026-08-19", "https://edziennik.gdansk.uw.gov.pl/legalact/2026/3219"),
  "246201": published("Plan ogólny gminy Bytom", "XXXV/319/26", "2026-07-27", "2026-08-05", "2026-09-05", "https://dzienniki.slask.eu/legalact/2026/4833"),
  "306101": published("Plan ogólny miasta Kalisza", "XXVIII/381/2026", "2026-04-30", "2026-05-07", "2026-05-22", "https://edziennik.poznan.uw.gov.pl/legalact/2026/3790"),
  "306201": published("Plan ogólny miasta Konina", "438", "2026-08-18", "2026-08-21", "2027-02-01", "https://edziennik.poznan.uw.gov.pl/legalact/2026/6136"),
});

// Te miasta nie mają usługi planu ogólnego, więc nie ma kogo o nią pytać.
export function onlyPublishedPog(teryt) {
  return Object.hasOwn(MUNICIPAL_SNAPSHOTS, teryt ?? "") && Boolean(MUNICIPAL_SNAPSHOTS[teryt].attribution);
}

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
const POG_MUNICIPAL_LAYER = new URL("../../../data/pog/", import.meta.url);

export function pogStatusLayer(value) {
  const name = String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}|[\s_-]/gu, "");
  if (name.endsWith("/adoption") || ["wtrakcieprzyjmowania", "adoption"].includes(name)) return "pogPending";
  if (name.endsWith("/elaboration") || ["wopracowaniu", "elaboration"].includes(name)) return "pogDraftRu";
  if (name.endsWith("/legalforce") || ["prawniewiazacylubrealizowany", "prawniewiazacy", "legalforce"].includes(name)) return "pogAdopted";
  return null;
}

export function createMunicipalPogSnapshots({ fetchImpl = globalThis.fetch, signal, today = polishToday, sources = MUNICIPAL_SNAPSHOTS } = {}) {
  const cache = new Map();
  return async function read(teryt, layerId) {
    const source = Object.hasOwn(sources, teryt) ? sources[teryt] : null;
    if (!source || layerId === "pogDraftRu") return null;
    const pending = today() < source.wejscieWZycie;
    if (layerId !== (pending ? "pogPending" : "pogAdopted")) return null;
    if (!cache.has(teryt)) {
      const job = (async () => {
        const url = new URL(teryt + ".geojson.gz", POG_MUNICIPAL_LAYER);
        const response = await fetchImpl(url.href, { method: "GET", signal, redirect: "error" });
        if (!response.ok || !response.body) throw new Error("Nie udało się odczytać kopii GML gminy.");
        const data = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
        if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("Nieprawidłowe dane stref POG.");
        return { features: data.features, infill: data.infill };
      })().catch(error => {
        cache.delete(teryt);
        throw error;
      });
      cache.set(teryt, job);
    }
    const { source: name = SOURCE, attribution, ...details } = source;
    const plan = { ...details, status: pending ? "Uchwalony – oczekuje na wejście w życie" : "Po dacie wejścia w życie wskazanej w uchwale" };
    return { ...await cache.get(teryt), plan, source: name, attribution };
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

const OPEN_DATE = { pogPending: "Uchwalony – oczekuje na wejście w życie", pogAdopted: "Po dacie wejścia w życie wskazanej w uchwale" };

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

export async function pogDetails(layerId, point, { acts = () => null, ...options }) {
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
