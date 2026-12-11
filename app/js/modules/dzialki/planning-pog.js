import { parcelContainsPoint } from "./egib.js";
import { loadRuPlanInfo } from "./planning-services.js";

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
const POG_MUNICIPAL_LAYER = new URL("../../../data/pog/", import.meta.url);

export function pogStatusLayer(value) {
  const name = String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}|[\s_-]/gu, "");
  if (name.endsWith("/adoption") || ["wtrakcieprzyjmowania", "adoption"].includes(name)) return "pogPending";
  if (name.endsWith("/elaboration") || ["wopracowaniu", "elaboration"].includes(name)) return "pogDraftRu";
  if (name.endsWith("/legalforce") || ["prawniewiazacylubrealizowany", "prawniewiazacy", "legalforce"].includes(name)) return "pogAdopted";
  return null;
}

function polishToday() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = type => parts.find(part => part.type === type).value;
  return [get("year"), get("month"), get("day")].join("-");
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
        return data.features;
      })().catch(error => {
        cache.delete(teryt);
        throw error;
      });
      cache.set(teryt, job);
    }
    const plan = { ...source, status: pending ? "Uchwalony – oczekuje na wejście w życie" : "Po dacie wejścia w życie wskazanej w uchwale" };
    return { features: await cache.get(teryt), plan, source: SOURCE };
  };
}

export function zonesInPogBounds(snapshot, [west, south, east, north]) {
  return snapshot.features.filter(({ bbox: [left, bottom, right, top] }) => left <= east && right >= west && bottom <= north && top >= south);
}

export function municipalPogAt(snapshot, { lat, lng }) {
  if (!snapshot) return null;
  const features = zonesInPogBounds(snapshot, [lng, lat, lng, lat]);
  const zones = features.filter(feature => parcelContainsPoint(feature.geometry, { lat, lng })).map(({ properties }) => ({
    ...properties, nazwa: ZONES[properties.symbol] ? "Strefa " + ZONES[properties.symbol][0] : undefined,
    maksUdzialPowierzchniZabudowy: percent(properties.maksUdzialPowierzchniZabudowy),
    maksWysokoscZabudowy: properties.maksWysokoscZabudowy ? properties.maksWysokoscZabudowy + " m" : undefined,
    minUdzialPowierzchniBiologicznieCzynnej: percent(properties.minUdzialPowierzchniBiologicznieCzynnej),
  }));
  return zones.length ? { plan: snapshot.plan, zones, source: snapshot.source } : null;
}

function percent(value) {
  return value == null ? undefined : value + "%";
}

export function municipalPogStyle(feature, layerId) {
  const color = ZONES[feature.properties.symbol]?.[1] ?? "#526c78";
  return { color, weight: 1.5, fillColor: color, fillOpacity: 0.3, dashArray: layerId === "pogPending" ? "5 3" : null };
}

export async function pogDetails(layerId, point, { signal, fetchImpl, municipal, snapshot }) {
  signal.throwIfAborted();
  const [national, local] = await Promise.all([
    loadRuPlanInfo("pog", point, { signal, fetchImpl, layerId, timeout: 8500 })
      .then(data => ({ ...data, source: data.zones.length || data.plan ? "Rejestr Urbanistyczny" : undefined }))
      .catch(error => { signal.throwIfAborted(); return { error }; }),
    Promise.resolve().then(snapshot).catch(() => null),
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
  let municipalFailed = false;
  const fallback = await Promise.resolve().then(municipal).catch(() => { signal.throwIfAborted(); municipalFailed = true; return null; });
  if (fallback) return fallback;
  if (national.plan) return { ...national, incomplete: municipalFailed };
  if (national.error) throw national.error;
  return { zones: [], plan: null, incomplete: municipalFailed };
}
