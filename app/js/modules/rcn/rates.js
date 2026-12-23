import { gapFact } from "./offers-gap.js";
import { BUILT_UNITS } from "./built-unit.js";
import { zoneLabel } from "./plan-zone.js";
import { updateText } from "./price-update.js";
import { asFiniteNumber, planLabel, RATE_CLASSES, rateExtrema, rateLabel, rateReason, RATE_REASONS } from "./records.js";

const number = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
// Bez jednostki porównawczej stawką jest cena całej transakcji.
export const wholePrices = analysis => analysis?.unit === "none";
export const rateSuffix = analysis => wholePrices(analysis) ? " zł" : " zł/m²";

export function rcnSample(values) {
  const count = values.length;
  const { min, max } = rateExtrema(values);
  if (count < 3) {
    return { count, average: null, median: null, min: null, max: null,
      notice: count ? "Próba liczy " + count + " — średnia i mediana od 3 stawek." : "Brak stawek w analizie." };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(count / 2);
  return {
    count, min, max,
    average: values.reduce((sum, value) => sum + value, 0) / count,
    median: count % 2 ? sorted[mid] : sorted[mid - 1] / 2 + sorted[mid] / 2,
    notice: count < 10 ? "Próba mała (n=" + count + ") — wynik orientacyjny" : "",
  };
}

export function selectRcnRates(rows, includeTentative = false) {
  const counts = { confirmed: 0, unconfirmed: 0, excluded: 0 };
  const reasons = {};
  const confirmed = [], expanded = [], records = [];
  let oldSource = false;
  for (const row of rows) {
    counts[row.rate_class]++;
    if (row.rate_reason) reasons[row.rate_reason] = (reasons[row.rate_reason] ?? 0) + 1;
    oldSource ||= !Object.hasOwn(row, "act_rate_status") && !Object.hasOwn(row, "act_components_complete");
    if (row.comparable_rate == null || row.rate_class === "excluded") continue;
    if (row.rate_class === "confirmed") confirmed.push(row.comparable_rate);
    expanded.push(row.comparable_rate);
    if (row.rate_class === "confirmed" || includeTentative) records.push(row);
  }
  const main = rcnSample(confirmed);
  const withTentative = expanded.length === confirmed.length ? main : rcnSample(expanded);
  return { rows, records, unit: rows[0]?.built_unit ?? "", counts, reasons, includeTentative, oldSource, main, withTentative,
    active: includeTentative ? withTentative : main };
}

export function qualificationFacts(analysis) {
  const { counts, main, withTentative, active } = analysis;
  const rate = value => value == null ? "—" : number.format(value) + rateSuffix(analysis);
  const rows = Object.entries(counts).map(([key, count]) => [RATE_CLASSES[key], count]);
  if (analysis.unit) rows.unshift(["Jednostka porównawcza", BUILT_UNITS[analysis.unit].label]);
  rows.push(["Stawki w statystykach", active.count]);
  if (active.median != null) rows.push(["Mediana transakcyjna", active.median], ["Średnia transakcyjna", active.average]);
  if (analysis.update) rows.push(["Aktualizacja cen", updateText(analysis.update)], ["Mediana przed aktualizacją", rate(analysis.update.median)]);
  if (analysis.purpose) rows.push(["Przeznaczenie działek", analysis.purpose]);
  if (analysis.offers) rows.push(["Oferty a transakcje", gapFact(analysis.offers)]);
  rows.push(["Zakres analizy", analysis.includeTentative ? "Potwierdzone i niepotwierdzone" : "Potwierdzone"]);
  rows.push(["Tylko potwierdzone", "n=" + main.count + " · mediana " + rate(main.median)]);
  const delta = withTentative.median != null && main.median > 0 ? (withTentative.median / main.median - 1) * 100 : null;
  rows.push(["Z uwzględnieniem niepotwierdzonych", "n=" + withTentative.count + " · mediana " + rate(withTentative.median)
    + (delta == null ? "" : " · różnica " + number.format(delta) + "%")]);
  for (const [reason, count] of Object.entries(analysis.reasons)) rows.push([RATE_REASONS[reason], count]);
  return rows;
}

export function qualificationNotices({ active }) {
  return active.notice ? [active.notice] : [];
}

const tenths = value => value == null ? null : Math.round(value * 10) / 10;

export function rcnTransactionRows(analysis, activeOnly = false) {
  const active = new Set(analysis.records);
  const rows = activeOnly ? analysis.records : analysis.rows;
  return rows.map(row => [
    row.date ?? "", row.address || row.local_id || "", row.price, row.area, row.original_price ?? row.rate_price, row.rate_area,
    active.has(row) && !wholePrices(analysis) ? row.comparable_rate : null, rateLabel(row), rateReason(row),
    row.market ?? "", row.function ?? "", row.floor ?? null, row.unit_number ?? "",
    row.local_id ?? "", row.transaction_id ?? "", row.price_source ?? "",
    row.building_count ?? null, row.parcel_count ?? null,
    row.lat, row.lon, row.similarity_score ?? null, row.right ?? "", row.building_area ?? null,
    row.building_footprint_area ?? null, row.building_floors ?? null, planLabel(row.plan_use), zoneLabel(row.plan_zone),
    row.plot?.text ?? "", tenths(row.plot?.width), tenths(row.plot?.length),
    ...(analysis.update ? [!active.has(row) ? null : wholePrices(analysis) ? row.rate_price : row.original_rate] : []),
  ]);
}

export const rcnTransactionHeaders = analysis => !analysis.update ? RCN_TRANSACTION_HEADERS
  : [...RCN_TRANSACTION_HEADERS, wholePrices(analysis) ? "Cena po aktualizacji (zł)" : "Stawka przed aktualizacją (zł/m²)"];

export const RCN_TRANSACTION_HEADERS = [
  "Data", "Adres / działka", "Cena w rekordzie (zł)", "Pow. rekordu (m²)",
  "Cena w podstawie stawki (zł)", "Pow. w podstawie stawki (m²)", "Stawka w analizie (zł/m²)", "Klasa", "Powód",
  "Rynek", "Funkcja", "Kondygnacja", "Nr lokalu", "ID obiektu", "ID transakcji", "Źródło ceny",
  "Budynki", "Działki", "Szerokość geogr.", "Długość geogr.", "Podobieństwo", "Prawo", "Pow. użytk. budynków",
  "Pow. zabudowy", "Kondygnacje nadziemne", "Przeznaczenie w planie", "Strefa planu ogólnego",
  "Wymiary działki", "Szerokość działki (m)", "Długość działki (m)",
];

// Powierzchnia działek z aktu jest tylko informacją o domu, nie wchodzi do żadnego przeliczenia.
export const landArea = row => row.act_parcels_area_total_m2 ?? row.area ?? null;

export function wordExportRecords(analysis, built) {
  return analysis.records.map(row => {
    const { rate_price: price, rate_area: rateArea, comparable_rate: priceM2 } = row;
    const record = { ...row, price, price_m2: priceM2, analysis_included: true, price_m2_quality: rateLabel(row) };
    if (!built) return { ...record, area: rateArea };
    const count = row.act_buildings_count || row.building_count;
    // Bez jednostki raport opisuje ceny całych nieruchomości, więc żadnej ceny za m² nie wysyłamy.
    if (wholePrices(analysis)) return { ...record, price_m2: null, building_price_m2: null, comparable_rate: null, price_source: "tran_cena_brutto",
      ownership_share: "1/1", building_count: count, area: landArea(row), building_area: null, building_area_basis: null };
    const estimated = ["footprint", "converted"].includes(row.built_unit);
    return {
      ...record, price_source: "tran_cena_brutto", building_price_m2: priceM2, ownership_share: "1/1",
      ...(estimated ? {
        building_area: null, building_area_complete: false, building_area_basis: "estimated_footprint_floors",
        building_estimated_area: rateArea, building_estimated_area_complete: true, building_estimated_area_count: count,
      } : { building_area: rateArea, building_area_basis: "usable", building_area_complete: true, building_area_count: count }),
      building_count: count, area: landArea(row),
      parcel_count: row.act_parcels_count ?? row.parcel_count, parcel_area_complete: true,
    };
  });
}
