import { landArea, qualificationNotices, rateSuffix, wholePrices } from "../modules/rcn/rates.js";
import { actPriceText } from "../modules/rcn/price-update.js";
import { asFiniteNumber, haversine, joinAddresses } from "../modules/rcn/records.js";
import { encodeContext } from "../context.js";
import { normalizeQuery } from "./normalize.js";
import { rateBands } from "./market-report.js";
import { gminaText, sharedSubject } from "./shared.js";

export const REPORT_MODULES = Object.freeze([
  { id: "verification", route: "start", label: "Weryfikacja nieruchomości" },
  { id: "rcn", label: "Analiza RCN" },
  { id: "oferty", label: "Analiza cen ofertowych" },
  { id: "podobne", label: "Rozkład nieruchomości podobnych" },
  { id: "gminy", label: "Podobieństwo gmin" },
  { id: "dzialki", label: "Analiza działki" },
]);

export const REPORT_STATES = Object.freeze({
  ready: "Wynik gotowy",
  partial: "Dane niepełne",
  empty: "Brak wyników",
});

const AVERAGES_LIMIT = 10;
const NEAREST_LIMIT = 10;
const SIMILAR_LIMIT = 15;
const OFFERS_LIMIT = 30;
const modulesById = new Set(REPORT_MODULES.map(({ id }) => id));
const number = new Intl.NumberFormat("pl", { maximumFractionDigits: 2, useGrouping: "always" });
export const reportNumber = (value, unit = "") => Number.isFinite(value) ? number.format(value) + unit : "brak danych";
// Kwoty od 1000 zł podajemy bez groszy.
export const wholeAmount = (value, unit = "") => reportNumber(Math.abs(value) >= 1000 ? Math.round(value) : value, unit);
export const subjectRateText = (price, area) => reportNumber(price, " zł") + " ÷ " + reportNumber(area, " m²") + " = " + wholeAmount(price / area, " zł/m²");

function locationKey(location) {
  return location?.version === "2" ? encodeContext(location).encoded : null;
}

function copyReportSection({ state, source, rows = [], facts = [], notices = [], chart, averages, priceTrend, comparison, map, nearest, pairs, offers, offersTitle, appendix, pending }) {
  return {
    state, source, rows: [...rows], facts: facts.map(pair => [...pair]), notices: [...notices],
    ...(chart && { chart: { ...chart, rows: chart.rows.map(row => ({ ...row })) } }),
    ...(averages && { averages: structuredClone(averages) }),
    ...(priceTrend && { priceTrend: { ...priceTrend } }),
    ...(comparison && { comparison: { ...comparison } }),
    ...(map && { map: structuredClone(map) }),
    ...(nearest && { nearest: structuredClone(nearest) }),
    ...(pairs && { pairs: structuredClone(pairs) }),
    ...(offers && { offers: offers.map(row => ({ ...row })) }),
    ...(offersTitle && { offersTitle }),
    ...(appendix && { appendix: structuredClone(appendix) }),
    ...(pending && { pending }),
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
    remove(location, id) {
      if (activeKey && locationKey(location) === activeKey && results.delete(id)) {
        for (const listener of listeners) listener(id);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Postęp uzupełniania danych, na które raport ma zaczekać, albo pusty tekst.
    pending() {
      for (const { pending } of results.values()) {
        const progress = pending?.();
        if (progress) return progress;
      }
      return "";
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
  const notices = [];
  const facts = [["Numer działki", id], ["Obręb", selection.region.name], ["Powierzchnia", egib?.area || "Brak danych"]];
  if (egib?.groupDescription) facts.push(["Grupa rejestrowa", egib.group + " · " + egib.groupDescription]);
  if (egib?.classUse?.length) facts.push(["Klasoużytki", egib.classUse.map(({ code }) => code).join(", ")]);
  if (egibState === "loading") notices.push("Obrys jest dostępny. Pobieranie danych ewidencyjnych w toku.");
  if (egibState === "error") notices.push("Obrys jest dostępny. Pobranie danych ewidencyjnych nie powiodło się.");
  const complete = egibState === "ready" && egib?.area && egib.area !== "brak danych";
  return { state: complete ? "ready" : "partial", source: demo ? "Obrys przykładowy" : "GUGiK ULDK i EGiB/KIEG", notices, facts };
}

function bandLabel({ lower, upper }, unit) {
  if (lower == null) return "poniżej " + reportNumber(upper, unit);
  if (upper == null) return reportNumber(lower, unit) + " i więcej";
  return reportNumber(lower) + (lower === upper ? "" : " – " + reportNumber(upper)) + unit;
}

function bandChart(title, bands, unit = " zł/m²") {
  if (!bands.length) return null;
  return {
    title,
    max: bands.reduce((largest, band) => Math.max(largest, band.count), 1),
    rows: bands.map(band => ({ label: bandLabel(band, unit), value: band.count, display: reportNumber(band.count) })),
  };
}

export function rateComparison(mean, rate, unit = " zł/m²") {
  if (![mean, rate].every(value => Number.isFinite(value) && value > 0)) return null;
  const difference = (rate / mean - 1) * 100;
  return Number.isFinite(difference) ? { title: unit === " zł" ? "Cena na tle średniej" : "Cena za m² na tle średniej", mean, rate, difference, unit } : null;
}

export function reportComparisonRows({ mean, rate, difference, unit }) {
  const percent = Math.round(difference * 10) / 10;
  return [
    ["Średnia próby", mean, wholeAmount(mean, unit)],
    ["Analizowana nieruchomość", rate, wholeAmount(rate, unit)],
    ["Odchylenie od średniej", null, (percent > 0 ? "+" : percent < 0 ? "−" : "") + reportNumber(Math.abs(percent), "%")],
  ];
}

export function percentDifference(value) {
  const percent = Math.round(value * 100);
  return (percent > 0 ? "+" : percent < 0 ? "−" : "") + Math.abs(percent) + "%";
}

// Raport mieści ulice albo obręby z największą liczbą transakcji.
function averagesTable({ title, column, entries }, unit) {
  const shown = entries.slice(0, AVERAGES_LIMIT);
  return {
    title: title + (entries.length > shown.length ? " · " + shown.length + " z " + entries.length : ""),
    headings: [column, "Transakcje", unit === " zł" ? "Śr. cena" : "Śr. cena/m²", "Różnica od średniej"],
    rows: shown.map(entry => [entry.street, reportNumber(entry.count), wholeAmount(entry.avg_price_m2, unit),
      percentDifference(entry.difference)]),
  };
}

function recordPoint({ lat, lon }) {
  const y = Number(lat), x = Number(lon);
  return y >= 48.8 && y <= 55.1 && x >= 13.8 && x <= 24.3 ? [y, x] : null;
}

export const distanceText = meters => meters < 1000 ? reportNumber(Math.round(meters), " m") : reportNumber(Math.round(meters / 100) / 10, " km");
// Po aktualizacji cen tabele podają przy adresie także cenę z aktu.
const addressCell = (row, describe, extra = "") => joinAddresses([String(describe(row) || "brak adresu").trim()]) + extra + actPriceText(row);

// Punkt samej ulicy nie wskazuje nieruchomości, więc odległości od niego nie podajemy.
export function subjectDistance(location) {
  const subject = location?.point?.role === "street" ? null : sharedSubject(location);
  return subject && (row => {
    const point = recordPoint(row);
    return point && haversine(...subject.point, ...point);
  });
}

function nearestTable(location, records, describe, built, mean, unit) {
  const distanceOf = subjectDistance(location);
  if (!distanceOf) return null;
  const priced = records.some(({ comparable_rate: rate }) => rate > 0);
  const perMeter = priced && unit !== " zł", land = built && !perMeter;
  const value = row => asFiniteNumber(priced ? row.comparable_rate : row.price);
  const located = records.flatMap(row => {
    const distance = distanceOf(row);
    return distance != null && row.rate_class !== "excluded" && value(row) > 0 ? [{ row, distance }] : [];
  }).sort((a, b) => Math.round(a.distance) - Math.round(b.distance) || String(b.row.date ?? "").localeCompare(String(a.row.date ?? "")));
  const nearest = located.slice(0, NEAREST_LIMIT);
  // Gdy tabela mieści wszystkie transakcje, ich średnia jest już w podsumowaniu analizy.
  const average = priced && mean > 0 && located.length > nearest.length
    ? nearest.reduce((sum, { row }) => sum + value(row), 0) / nearest.length : null;
  return nearest.length ? {
    title: "Najbliższe transakcje",
    headings: ["Adres", "Odległość", "Data", land ? "Pow. gruntu" : "Powierzchnia", perMeter ? "Cena/m²" : "Cena"],
    rows: nearest.map(({ row, distance }) => [addressCell(row, describe), distanceText(distance),
      row.date || "brak daty", wholeAmount(asFiniteNumber(land ? landArea(row) : row.rate_area ?? row.area), " m²"),
      wholeAmount(value(row), perMeter ? " zł/m²" : " zł")]),
    ...(average && { summary: "Średnia z tych transakcji: " + wholeAmount(average, unit) + " ("
      + percentDifference(average / mean - 1) + " od średniej z całej analizy)" }),
  } : null;
}

// Domy, z których policzono wartość analizowanej nieruchomości. Zastępują najbliższe transakcje.
// Bez punktu nieruchomości pasujących domów może być więcej niż wierszy, wtedy zostają te o najbliższej powierzchni.
function similarHousesTable(location, { rows, area, rate, value }, describe) {
  const distanceOf = subjectDistance(location);
  const shown = rows.length <= SIMILAR_LIMIT ? rows
    : [...rows].sort((a, b) => Math.abs(a.rate_area - area) - Math.abs(b.rate_area - area)).slice(0, SIMILAR_LIMIT);
  const cells = row => {
    const distance = distanceOf?.(row), land = asFiniteNumber(landArea(row));
    return [addressCell(row, describe, land > 0 ? ", grunt " + reportNumber(Math.round(land), " m²") : ""),
      ...(distanceOf ? [distance == null ? "—" : distanceText(distance)] : []),
      row.date || "brak daty", wholeAmount(row.rate_area, " m²"),
      wholeAmount(asFiniteNumber(row.original_price ? row.rate_price : row.price), " zł"), wholeAmount(row.comparable_rate, " zł/m²")];
  };
  return {
    title: "Podobne domy użyte do wyliczenia wartości" + (rows.length > shown.length ? " · " + shown.length + " z " + rows.length : ""),
    headings: ["Adres", ...(distanceOf ? ["Odległość"] : []), "Data", "Pow. porówn.", "Cena", "Cena/m²"],
    widths: [...(distanceOf ? [20] : []), 25.5, 25, 25, 26],
    rows: shown.map(cells),
    summary: "Mediana " + reportNumber(rate, " zł/m²") + " × " + reportNumber(area, " m²") + " = " + reportNumber(Math.round(value), " zł"),
  };
}

function transactionMap(records, describe) {
  const points = new Map();
  for (const record of records) {
    const point = recordPoint(record);
    if (!point) continue;
    const [y, x] = point;
    const key = y.toFixed(5) + "/" + x.toFixed(5);
    const label = String(describe(record) || "").trim();
    if (!points.has(key)) points.set(key, { lat: y, lon: x, labels: new Set(), rates: [], count: 0 });
    const group = points.get(key);
    group.count += 1;
    if (label) group.labels.add(label);
    if (record.comparable_rate > 0) group.rates.push(record.comparable_rate);
  }
  return [...points.values()].map(({ labels, rates, ...point }) => ({ ...point, address: joinAddresses(labels),
    average: rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : null }));
}

export function transactionReport(location, params, stats, {
  property, rateLabel, source, demo, fallback, limited, analysis, records = [], subjectRate, built = false, extraFacts = [],
  describe = ({ address, local_id: parcel }) => address || parcel, averages, priceTrend, pending, pairs = null,
}) {
  if (!location) return null;
  const gmina = location.canonicalGmina ?? location.gmina;
  const whole = params.area_admin_level === "gmina" && params.gmina_teryt6 === gmina.terc7.slice(0, 6);
  const place = location.place && normalizeQuery(params.city) === normalizeQuery(location.place.name)
    && params.teryt === (location.place.terc7 ?? location.gmina.terc7).slice(0, 6);
  if (!whole && !place) return null;
  const scope = whole || fallback ? gminaText(gmina) : location.place.name + (params.street ? " · " + params.street : "");
  const area = params.area_mode === "polygon" ? " · obszar z mapy"
    : params.use_radius === "true" ? " · promień " + params.radius_m + " m" : "";
  const rows = [];
  const notices = analysis ? qualificationNotices(analysis) : [];
  const priceOnly = wholePrices(analysis), unit = rateSuffix(analysis);
  const facts = [
    ["Rodzaj", property],
    ["Zakres", scope + area],
    ["Daty transakcji", (params.date_from || "brak daty od") + " – " + (params.date_to || "brak daty do")],
    ["Transakcje w analizie", reportNumber(stats.count)],
  ];
  facts.push(...extraFacts);
  const range = (min, max, unit) => Number.isFinite(min) && Number.isFinite(max)
    ? wholeAmount(min) + " – " + wholeAmount(max, unit) : "brak danych";
  const mean = analysis ? analysis.active.average : stats.avg_price_m2;
  const median = analysis ? analysis.active.median : stats.median_price_m2;
  if (mean != null) {
    rows.push(rateLabel);
    if (priceOnly) facts.push(["Mediana ceny transakcji", wholeAmount(median, unit)], ["Średnia cena transakcji", wholeAmount(mean, unit)],
      ["Przedział cen transakcji", range(stats.min_price_m2, stats.max_price_m2, unit)],
      ...(stats.avg_area > 0 ? [["Średnia powierzchnia gruntu", reportNumber(stats.avg_area, " m²")]] : []));
    else facts.push(["Mediana transakcyjna", wholeAmount(median, " zł/m²")],
      ["Średnia transakcyjna", wholeAmount(mean, " zł/m²")],
      ["Przedział stawek", range(stats.min_price_m2, stats.max_price_m2, " zł/m²")],
      ["Średnia cena transakcji", wholeAmount(stats.avg_transaction_value, " zł")],
      ["Przedział cen transakcji", range(stats.min_transaction_value, stats.max_transaction_value, " zł")],
      ...(built ? [["Średnia powierzchnia porównawcza", reportNumber(stats.avg_unit_area, " m²")],
        ...(stats.avg_area > 0 ? [["Średnia powierzchnia gruntu", reportNumber(stats.avg_area, " m²")]] : [])]
        : [["Średnia powierzchnia", reportNumber(stats.avg_area, " m²")]]));
  }
  if (fallback) notices.push("API rozszerzyło zakres miejscowości na całą gminę.");
  if (limited) notices.push("Wynik ograniczony limitem liczby rekordów.");
  const total = analysis?.rows.length ?? stats.count;
  const state = !total ? "empty" : fallback || limited || stats.price_m2_count < total || analysis?.active.notice
    ? "partial" : "ready";
  const points = transactionMap(records, describe);
  return { state, source: demo ? "Transakcje przykładowe" : source, rows, facts, notices,
    comparison: rateComparison(mean, subjectRate, unit),
    chart: bandChart(priceOnly ? "Rozkład cen transakcji" : "Rozkład stawek transakcyjnych", rateBands(records.map(row => row.comparable_rate)), unit),
    averages: averages?.entries.length ? averagesTable(averages, unit) : null, priceTrend, pending, pairs,
    map: points.length ? { points, demo: Boolean(demo), unit } : null,
    nearest: stats.similar ? similarHousesTable(location, stats.similar, describe) : nearestTable(location, records, describe, built, mean, unit),
  };
}

// Statystyki obejmują wszystkie wybrane oferty, a długa lista tylko najbardziej zbliżone do nieruchomości.
function listedOffers(offers, area, median) {
  if (!(offers?.length > OFFERS_LIMIT)) return { offers };
  const [key, target, name] = area > 0 ? ["area", area, "powierzchni " + reportNumber(area, " m²")] : ["priceM2", median, "mediany"];
  const gap = row => Number.isFinite(row[key]) ? Math.abs(row[key] - target) : Number.MAX_VALUE;
  return {
    offers: [...offers].sort((a, b) => gap(a) - gap(b)).slice(0, OFFERS_LIMIT),
    offersTitle: "Oferty najbliższe " + name + " · " + OFFERS_LIMIT + " z " + reportNumber(offers.length),
  };
}

export function askingPriceReport({ propertyType, place, count, totalPrices, unitPrices, priceBands, radius,
  areaFilter, failedSources, limitedRadiusSources, demo, offers, subject, subjectRate }) {
  const notices = [];
  const facts = [
    ["Zakres", place.name + " · " + propertyType.toLocaleLowerCase("pl") + (radius > 0 ? " · promień " + reportNumber(radius, " km") : "")],
    ["Powierzchnia", areaFilter],
    ["Wybrane oferty", reportNumber(count)],
  ];
  if (unitPrices.count) facts.push(["Mediana ofertowa", wholeAmount(unitPrices.median, " zł/m²")],
    ["Średnia ofertowa", wholeAmount(unitPrices.mean, " zł/m²")]);
  if (totalPrices?.count) facts.push(["Średnia cena oferty", wholeAmount(totalPrices.mean, " zł")]);
  if (subjectRate > 0 && subject) facts.push(["Analizowana nieruchomość", subjectRateText(subject.price, subject.area)]);
  if (failedSources) notices.push("Niedostępne portale " + reportNumber(failedSources) + ".");
  if (limitedRadiusSources) notices.push("Portale z ograniczonym promieniem " + reportNumber(limitedRadiusSources) + ".");
  const state = !count ? "empty" : failedSources || limitedRadiusSources || unitPrices.count < count ? "partial" : "ready";
  const chart = bandChart("Liczba ofert według stawki za m²", priceBands?.unit ?? []);
  return { state, source: demo ? "Oferty przykładowe" : "Wybrane ogłoszenia z portali", notices, facts, chart,
    ...listedOffers(offers, subject?.area, unitPrices.median), comparison: rateComparison(unitPrices.mean, subjectRate) };
}
