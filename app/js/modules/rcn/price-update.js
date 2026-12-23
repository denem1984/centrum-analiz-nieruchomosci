import { asFiniteNumber, classify, marketKind } from "./records.js";

const DAY = 86_400_000, YEAR = 365;
const MIN_COUNT = 10, MIN_DAYS = 180;

const dayOf = date => /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? Date.parse(date) / DAY : NaN;
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = value => Math.round(value * 10) / 10 || 0;
const amount = value => Math.round(value).toLocaleString("pl-PL", { useGrouping: "always" }) + "\u00a0zł";

export const originalRate = row => row.original_rate ?? row.comparable_rate;
export const signedPercent = value => value.toLocaleString("pl-PL", { maximumFractionDigits: 1, signDisplay: "exceptZero" }) + "%";

// Zmiana wpisana przez użytkownika. Puste pole, zero i wartość spoza zakresu zostawiają ceny z aktów.
export function readUpdate(percent, date) {
  const value = asFiniteNumber(percent);
  return value && value >= -50 && value <= 100 && Number.isFinite(dayOf(date)) ? { percent: value, date } : null;
}

// Cena na dzień analizy = cena z aktu × (1 + zmiana roczna × liczba dni / 365).
export function updateRates(rows, { percent, date }) {
  const day = dayOf(date);
  for (const row of rows) {
    if (row.comparable_rate == null) continue;
    const factor = 1 + percent / 100 * (day - dayOf(row.date)) / YEAR;
    if (factor > 0) {
      row.original_rate = row.comparable_rate;
      row.original_price = row.rate_price;
      row.comparable_rate *= factor;
      row.rate_price *= factor;
    } else classify(row, "excluded", "update_unknown");
    for (const key of ["price_m2", "building_price_m2", "land_price_m2_aux"]) if (row[key] != null) row[key] = row.comparable_rate;
  }
  return rows;
}

// Roczna zmiana cen z linii trendu. Rynek pierwotny i wtórny mają osobne poziomy cen,
// żeby zmiana ich udziału w czasie nie udawała zmiany cen.
export function priceTrend(rows) {
  const points = rows.map(row => ({ day: dayOf(row.date), rate: originalRate(row), market: marketKind(row.market) }))
    .filter(({ day, rate }) => Number.isFinite(day) && rate > 0);
  const days = points.map(({ day }) => day);
  if (points.length < MIN_COUNT || days.reduce((a, b) => Math.max(a, b)) - days.reduce((a, b) => Math.min(a, b)) < MIN_DAYS) return null;
  const groups = [...Map.groupBy(points, ({ market }) => market).values()];
  const centred = groups.flatMap(group => {
    const middle = mean(group.map(({ day }) => day)), level = mean(group.map(({ rate }) => rate));
    return group.map(({ day, rate }) => [(day - middle) / YEAR, rate / level - 1]);
  });
  const spread = centred.reduce((sum, [x]) => sum + x * x, 0), free = points.length - groups.length - 1;
  if (!(spread > 0)) return null;
  const slope = centred.reduce((sum, [x, y]) => sum + x * y, 0) / spread;
  const error = Math.sqrt(centred.reduce((sum, [x, y]) => sum + (y - slope * x) ** 2, 0) / free / spread);
  // Przedział 95%; dopisek przybliża rozkład t dla małych prób.
  const margin = error * (1.96 + 2.4 / free);
  return { count: points.length, percent: round(slope * 100), low: round((slope - margin) * 100), high: round((slope + margin) * 100) };
}

export const trendText = ({ count, percent, low, high }) => "Z " + count + " transakcji: " + signedPercent(percent)
  + " rocznie (przedział " + signedPercent(low) + " do " + signedPercent(high) + ").";

const dateText = date => date.split("-").reverse().join(".");
export const updateText = ({ percent, date, count }) => "na " + dateText(date) + ", " + signedPercent(percent) + " rocznie"
  + (count ? " (z " + count + " transakcji)" : "");

// Dopisek do adresu w tabelach raportów, w których cena jest po aktualizacji.
export const actPriceText = ({ original_price: price }) => price > 0 ? ", cena z aktu " + amount(price) : "";

export const updateMethod = ({ percent, date, count }, median) => " Ceny zaktualizowano na " + dateText(date)
  + ", przyjmując zmianę " + signedPercent(percent) + " rocznie" + (count ? ", wyliczoną z trendu cen " + count + " transakcji" : "")
  + ": cena z aktu × (1 + zmiana roczna × liczba dni od transakcji / 365)."
  + (median ? " Mediana przed aktualizacją: " + median + "." : "");
