import { qualificationFacts } from "../modules/rcn/rates.js";
import { encodeContext } from "../context.js";
import { normalizeQuery } from "./normalize.js";

export const REPORT_MODULES = Object.freeze([
  { id: "verification", route: "start", label: "Weryfikacja nieruchomości" },
  { id: "dzialki", label: "Analiza działki" },
  { id: "rcn", label: "Analiza RCN" },
  { id: "oferty", label: "Analiza cen ofertowych" },
  { id: "podobne", label: "Rozkład nieruchomości podobnych" },
  { id: "gminy", label: "Podobieństwo gmin" },
]);

export const REPORT_STATES = Object.freeze({
  ready: "Wynik gotowy",
  partial: "Dane niepełne",
  empty: "Brak wyników",
});

const modulesById = new Set(REPORT_MODULES.map(({ id }) => id));
const number = new Intl.NumberFormat("pl", { maximumFractionDigits: 2 });
export const reportNumber = (value, unit = "") => Number.isFinite(value) ? number.format(value) + unit : "brak danych";

function locationKey(location) {
  return location?.version === "2" ? encodeContext(location).encoded : null;
}

function copyReportSection({ state, source, rows = [], facts = [], chart }) {
  return {
    state, source, rows: [...rows], facts: facts.map(pair => [...pair]),
    ...(chart && { chart: { ...chart, rows: chart.rows.map(row => ({ ...row })) } }),
  };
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
      if (!Object.hasOwn(REPORT_STATES, result.state)) return false;
      results.set(id, copyReportSection(result));
      for (const listener of listeners) listener(id);
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read(location) {
      if (!activeKey || locationKey(location) !== activeKey) return null;
      const sections = REPORT_MODULES.filter(({ id }) => results.has(id))
        .map(module => ({ ...module, ...copyReportSection(results.get(module.id)) }));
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
  const rows = [];
  const facts = [["Numer działki", id], ["Obręb", selection.region.name], ["Powierzchnia", egib?.area || "Brak danych"]];
  if (egib?.groupDescription) facts.push(["Grupa rejestrowa", egib.group + " · " + egib.groupDescription]);
  if (egib?.classUse?.length) facts.push(["Klasoużytki", egib.classUse.map(({ code }) => code).join(", ")]);
  if (egibState === "loading") rows.push("Obrys jest dostępny. Pobieranie danych ewidencyjnych w toku.");
  if (egibState === "error") rows.push("Obrys jest dostępny. Pobranie danych ewidencyjnych nie powiodło się.");
  if (egibState === "demo") rows.push("Podgląd obejmuje przykładowy obrys działki.");
  const complete = egibState === "ready" && egib?.area && egib.area !== "brak danych";
  return { state: complete ? "ready" : "partial", source: demo ? "Obrys przykładowy" : "GUGiK ULDK i EGiB/KIEG", rows, facts };
}

export function transactionReport(location, params, stats, { property, rateLabel, source, demo, fallback, limited, analysis }) {
  if (!location) return null;
  const gmina = location.canonicalGmina ?? location.gmina;
  const whole = params.area_admin_level === "gmina" && params.gmina_teryt6 === gmina.terc7.slice(0, 6);
  const place = location.place && normalizeQuery(params.city) === normalizeQuery(location.place.name)
    && params.teryt === (location.place.terc7 ?? location.gmina.terc7).slice(0, 6);
  if (!whole && !place) return null;
  const scope = whole ? "gmina " + gmina.name : location.place.name + (params.street ? " · " + params.street : "");
  const area = params.area_mode === "polygon" ? " · obszar z mapy"
    : params.use_radius === "true" ? " · promień " + params.radius_m + " m" : "";
  const rows = [];
  const facts = [
    ["Rodzaj", property],
    ["Zakres", scope + area],
    ["Daty transakcji", (params.date_from || "brak daty od") + " – " + (params.date_to || "brak daty do")],
    ["Transakcje w analizie", reportNumber(stats.count)],
  ];
  if (analysis) {
    for (const [label, value] of qualificationFacts(analysis)) {
      facts.push([label, typeof value === "number" ? reportNumber(value,
        label.endsWith("transakcyjna") ? " zł/m²" : "") : value]);
    }
    if (analysis.active.median != null) rows.push(rateLabel);
  } else facts.push(["Stawki w statystykach", reportNumber(stats.price_m2_count)]);
  if (!analysis && stats.price_m2_count) {
    rows.push(rateLabel);
    facts.push(["Mediana transakcyjna", reportNumber(stats.median_price_m2, " zł/m²")],
      ["Średnia transakcyjna", reportNumber(stats.avg_price_m2, " zł/m²")]);
  }
  if (fallback) rows.push("API rozszerzyło zakres miejscowości na całą gminę.");
  if (limited) rows.push("Wynik ograniczony limitem liczby rekordów.");
  const total = analysis?.rows.length ?? stats.count;
  const state = !total ? "empty" : fallback || limited || stats.price_m2_count < total || analysis?.active.notice
    ? "partial" : "ready";
  return { state, source: demo ? "Transakcje przykładowe" : source, rows, facts };
}

export function askingPriceReport({ propertyType, place, count, unitPrices, priceBands, radius, areaFilter, failedSources, limitedRadiusSources, demo }) {
  const rows = [];
  const facts = [
    ["Zakres", place.name + " · " + propertyType + " · promień " + reportNumber(radius, " km")],
    ["Powierzchnia", areaFilter],
    ["Oferty po usunięciu duplikatów", reportNumber(count)],
    ["Stawki w statystykach", reportNumber(unitPrices.count)],
  ];
  if (unitPrices.count) facts.push(["Mediana ofertowa", reportNumber(unitPrices.median, " zł/m²")],
    ["Średnia ofertowa", reportNumber(unitPrices.mean, " zł/m²")]);
  if (failedSources) rows.push("Niedostępne portale " + reportNumber(failedSources) + ".");
  if (limitedRadiusSources) rows.push("Portale z ograniczonym promieniem " + reportNumber(limitedRadiusSources) + ".");
  if (propertyType !== "mieszkanie") rows.push("Portale mogą uwzględnić miejscowości o tej samej nazwie.");
  const state = !count ? "empty" : failedSources || limitedRadiusSources || unitPrices.count < count ? "partial" : "ready";
  const bands = priceBands?.unit ?? [];
  const chart = bands.length ? {
    title: "Liczba ofert według stawki za m²",
    max: bands.reduce((largest, band) => Math.max(largest, band.count), 1),
    rows: bands.map(({ lower, upper, count }) => ({
      label: reportNumber(lower) + (lower === upper ? "" : " – " + reportNumber(upper)) + " zł/m²",
      value: count, display: reportNumber(count),
    })),
  } : null;
  return { state, source: demo ? "Oferty przykładowe" : "Portale uwzględnione w analizie Ofert", rows, facts, chart };
}
