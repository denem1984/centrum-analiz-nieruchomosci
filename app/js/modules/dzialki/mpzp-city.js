// Plany miejscowe z usługi miasta, która podaje granice jako dane (ArcGIS REST), a nie jako tabelę do kliknięcia.
import { mpzpStage } from "./planning-services.js";

// Etap wynika z warstwy, żeby projekt nigdy nie został pokazany jako plan obowiązujący.
const STAGES = { inForce: "", draft: "w opracowaniu", pending: "w trakcie przyjmowania" };
const FIELDS = "LOKALNYID,TYTUL,DOKUMENT_UCHWALAJACY,OBOWIAZUJEOD,POCZATEKWERSJIOBIEKTU,STATUS_NAZWA,RYSUNKI,DOKUMENTY_POZOSTALE";

// „place” to punkt mapy albo zasięg działki w metrach (EPSG:2180). Granice są potrzebne tylko dla działki.
export function buildCityPlanUrl(server, layer, place) {
  const area = Array.isArray(place), values = area ? place : [place.lng, place.lat];
  if (values.length !== (area ? 4 : 2) || !values.every(Number.isFinite)) throw new TypeError("Nieprawidłowe miejsce zapytania o plan.");
  return server + "/" + layer + "/query?" + new URLSearchParams({ f: "json", geometry: values.map(value => value.toFixed(area ? 2 : 7)).join(","),
    geometryType: area ? "esriGeometryEnvelope" : "esriGeometryPoint", inSR: area ? "2180" : "4326", spatialRel: "esriSpatialRelIntersects",
    outFields: FIELDS, returnGeometry: String(area), ...(area ? { outSR: "2180" } : {}) });
}

// Pola z dokumentami to JSON, ale część wpisów ma w środku nowe linie albo cudzysłowy, więc nie da się ich odczytać w całości.
const parts = (text, name) => [...String(text ?? "").matchAll(new RegExp('"' + name + '":\\s*"([^"]*)"', "g"))].map(match => match[1].replace(/\s+/g, " ").trim());
const day = value => String(value ?? "").match(/^\d{4}-\d\d-\d\d/)?.[0];

// Plan z tej listy nadal obowiązuje, więc uchylenie i unieważnienie dotyczą tylko jego części.
const CHANGES = [["dokumentZmieniajacy", "Zmieniony przez"], ["dokumentUchylajacy", "W części uchylony przez"], ["dokumentUniewazniajacy", "W części unieważniony przez"]];
const actYear = ({ nr }) => { const year = Number(/\/(\d\d)$/.exec(nr)?.[1] ?? NaN); return Number.isNaN(year) ? Infinity : year + (year > 80 ? 1900 : 2000); };
function planChanges(text) {
  const acts = (String(text ?? "").match(/\{[^{}]*\}/g) ?? []).map(item => ({ rola: parts(item, "rola")[0], nr: parts(item, "numeridentyfikacyjny")[0], href: parts(item, "lacze")[0] }));
  return CHANGES.map(([rola, nazwa]) => ({ nazwa, akty: acts.filter(act => act.rola === rola && act.nr).map(({ nr, href }) => ({ nr, href }))
    .sort((a, b) => actYear(a) === actYear(b) ? 0 : actYear(a) - actYear(b)) })).filter(item => item.akty.length);
}

export function parseCityPlans(data, stage) {
  if (!Array.isArray(data?.features) || data.exceededTransferLimit) throw new Error("Niepełna odpowiedź usługi miasta.");
  return data.features.map(({ attributes: a, geometry }) => {
    const etap = mpzpStage(STAGES[stage] || a.STATUS_NAZWA), zmiany = etap ? [] : planChanges(a.DOKUMENTY_POZOSTALE);
    const links = [["Uchwała", parts(a.DOKUMENT_UCHWALAJACY, "lacze")[0]], ...[...new Set(parts(a.RYSUNKI, "legenda"))].map(href => ["Legenda rysunku", href])]
      .filter(([, href]) => /^https:\/\//.test(href ?? "")).map(([label, href]) => ({ label, href }));
    return { tytul: a.TYTUL?.replace(/\s+/g, " ").trim(), uchwala: parts(a.DOKUMENT_UCHWALAJACY, "numeridentyfikacyjny")[0] || undefined, status: a.STATUS_NAZWA || undefined,
      // „OBOWIAZUJEOD” to data ostatniej zmiany planu, a nie jego wejścia w życie: przy uchwale z 2009 roku bywa rok 2021.
      ...(etap ? { etap, wersjaOd: day(a.POCZATEKWERSJIOBIEKTU) } : { wersjaOd: day(a.OBOWIAZUJEOD) }), links, ...(zmiany.length ? { zmiany } : {}),
      ...(geometry ? { rings: geometry.rings } : {}) };
  });
}

// Brak odpowiedzi choćby jednej warstwy to awaria, a nie brak planu.
export async function loadCityPlans({ server, planLayers }, place, request) {
  const found = await Promise.all(Object.keys(STAGES).map(async stage => parseCityPlans(await request(buildCityPlanUrl(server, planLayers[stage], place)), stage)));
  return found.flat();
}
