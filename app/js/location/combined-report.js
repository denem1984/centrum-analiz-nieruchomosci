import { encodeContext } from "../context.js";
import { normalizeQuery } from "./normalize.js";

export const REPORT_MODULES = Object.freeze([
  { id: "verification", route: "start", label: "Weryfikacja nieruchomości", prompt: "Sprawdź gminę i świadectwo energetyczne w Starcie." },
  { id: "dzialki", label: "Działki", prompt: "Otwórz działkę lub wyszukaj numer w obrębie wybranym w Start." },
  { id: "rcn", label: "RCN", prompt: "Wyszukaj transakcje dla bieżącej lokalizacji." },
  { id: "oferty", label: "Oferty", prompt: "Ustal miejscowość w Start i wyszukaj oferty." },
  { id: "podobne", label: "Podobne", prompt: "Wskaż działkę lub adres w Start i dodaj nieruchomość porównawczą." },
  { id: "gminy", label: "Gminy", prompt: "Oblicz podobieństwo dla gminy wybranej w Start." },
]);

export const REPORT_STATES = Object.freeze({
  ready: "Wynik gotowy",
  partial: "Dane niepełne",
  empty: "Brak wyników",
  missing: "Do wykonania",
});

const modulesById = new Set(REPORT_MODULES.map(({ id }) => id));
const number = new Intl.NumberFormat("pl", { maximumFractionDigits: 2 });
export const reportNumber = (value, unit = "") => Number.isFinite(value) ? number.format(value) + unit : "brak danych";

function locationKey(location) {
  return location?.version === "2" ? encodeContext(location).encoded : null;
}

export function createCombinedReportStore() {
  let activeKey = null;
  const results = new Map();
  const listeners = new Set();
  return {
    useLocation(location) {
      const key = locationKey(location);
      if (key !== activeKey) results.clear();
      activeKey = key;
    },
    save(location, id, result) {
      if (!activeKey || locationKey(location) !== activeKey || !modulesById.has(id)) return false;
      if (!result) return false;
      const { state, source, rows } = result;
      if (!Object.hasOwn(REPORT_STATES, state) || state === "missing") return false;
      results.set(id, { state, source, rows: [...rows] });
      for (const listener of listeners) listener(id);
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read(location) {
      if (!activeKey || locationKey(location) !== activeKey) return null;
      const sections = REPORT_MODULES.map((module) => {
        const result = results.get(module.id);
        if (!result) return { ...module, state: "missing", rows: [module.prompt] };
        return { ...module, ...result, rows: [...result.rows] };
      });
      return { location, sections };
    },
  };
}

export const combinedReport = createCombinedReportStore();

export function parcelReport(location, selection, demo) {
  const id = selection?.parcel?.id;
  if (!id || !location?.district || selection.region?.code !== location.district.id
      || (location.parcel && location.parcel.id !== id)) return null;
  const { egib, egibState } = selection;
  const rows = ["Działka " + id + " · obręb " + selection.region.name + "."];
  if (egib?.area) rows.push("Powierzchnia " + egib.area + ".");
  if (egib?.groupDescription) rows.push("Grupa rejestrowa " + egib.group + " · " + egib.groupDescription + ".");
  if (egib?.classUse?.length) rows.push("Klasoużytki " + egib.classUse.map(({ code }) => code).join(", ") + ".");
  if (egibState === "loading") rows.push("Obrys jest dostępny. Pobieranie danych ewidencyjnych w toku.");
  if (egibState === "error") rows.push("Obrys jest dostępny. Pobranie danych ewidencyjnych nie powiodło się.");
  if (egibState === "demo") rows.push("Podgląd obejmuje przykładowy obrys działki.");
  const complete = egibState === "ready" && egib?.area && egib.area !== "brak danych";
  return { state: complete ? "ready" : "partial", source: demo ? "Obrys przykładowy" : "GUGiK ULDK i EGiB/KIEG", rows };
}

export function transactionReport(location, params, stats, { property, rateLabel, source, demo, fallback, limited }) {
  if (!location) return null;
  const gmina = location.canonicalGmina ?? location.gmina;
  const whole = params.area_admin_level === "gmina" && params.gmina_teryt6 === gmina.terc7.slice(0, 6);
  const place = location.place && normalizeQuery(params.city) === normalizeQuery(location.place.name)
    && params.teryt === (location.place.terc7 ?? location.gmina.terc7).slice(0, 6);
  if (!whole && !place) return null;
  const scope = whole ? "gmina " + gmina.name : location.place.name + (params.street ? " · " + params.street : "");
  const area = params.area_mode === "polygon" ? " · obszar z mapy"
    : params.use_radius === "true" ? " · promień " + params.radius_m + " m" : "";
  const rows = [
    "Rodzaj · " + property + ". Zakres · " + scope + area + ".",
    "Daty transakcji · " + (params.date_from || "brak daty od") + " – " + (params.date_to || "brak daty do") + ".",
    "Transakcje w analizie " + reportNumber(stats.count) + " · stawki w statystykach " + reportNumber(stats.price_m2_count) + ".",
  ];
  if (stats.price_m2_count) {
    rows.push(rateLabel + " · mediana " + reportNumber(stats.median_price_m2, " zł/m²")
      + " · średnia " + reportNumber(stats.avg_price_m2, " zł/m²") + ".");
  }
  if (fallback) rows.push("API rozszerzyło zakres miejscowości na całą gminę.");
  if (limited) rows.push("Wynik ograniczony limitem liczby rekordów.");
  const state = !stats.count ? "empty" : fallback || limited || stats.price_m2_count < stats.count ? "partial" : "ready";
  return { state, source: demo ? "Transakcje przykładowe" : source, rows };
}

export function askingPriceReport({ propertyType, place, count, unitPrices, radius, areaFilter, failedSources, limitedRadiusSources, demo }) {
  const rows = [
    place.name + " · " + propertyType + " · promień " + reportNumber(radius, " km") + " · " + areaFilter + ".",
    "Oferty po usunięciu duplikatów " + reportNumber(count) + " · stawki w statystykach " + reportNumber(unitPrices.count) + ".",
  ];
  if (unitPrices.count) rows.push("Ceny ofertowe · mediana " + reportNumber(unitPrices.median, " zł/m²")
    + " · średnia " + reportNumber(unitPrices.mean, " zł/m²") + ".");
  if (failedSources) rows.push("Niedostępne portale " + reportNumber(failedSources) + ".");
  if (limitedRadiusSources) rows.push("Portale z ograniczonym promieniem " + reportNumber(limitedRadiusSources) + ".");
  if (propertyType !== "mieszkanie") rows.push("Portale mogą uwzględnić miejscowości o tej samej nazwie.");
  const state = !count ? "empty" : failedSources || limitedRadiusSources || unitPrices.count < count ? "partial" : "ready";
  return { state, source: demo ? "Oferty przykładowe" : "Portale uwzględnione w analizie Ofert", rows };
}
