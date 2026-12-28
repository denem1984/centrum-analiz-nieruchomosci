import { planText } from "./plan-zone.js";
import { actPriceText } from "./price-update.js";
import { asFiniteNumber, joinAddresses } from "./records.js";

export const MIN_PAIRS = 3, MAX_PAIRS = 5;
export const PAIR_RATINGS = [["1", "gorsza", "gorsza"], ["2", "przeciętna", "przec."], ["3", "lepsza", "lepsza"]];
// Same nazwy cech, bez wag. Cecha bez wagi nie bierze udziału w porównaniu.
export const PAIR_FEATURES = {
  lokale: ["Lokalizacja", "Powierzchnia", "Standard", "Kondygnacja"],
  grunt_niezabudowany: ["Lokalizacja", "Powierzchnia", "Kształt i dojazd", "Uzbrojenie"],
  grunt_zabudowany: ["Lokalizacja", "Powierzchnia działki", "Stan techniczny", "Standard"],
};

const TITLE = "Porównanie parami";
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const plain = (value, digits) => value.toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const signed = (value, digits) => (value > 0 ? "+" : value < 0 ? "−" : "") + plain(Math.abs(value), digits);
const ratingName = (value, short = false) => PAIR_RATINGS.find(([id]) => id === value)?.[short ? 2 : 1] ?? "";

// Ceny od 1000 zł liczymy w pełnych złotych, niższe (np. grunt za m²) z groszami. Zaokrąglamy każdy krok,
// żeby działania w raporcie zgadzały się z podanymi liczbami.
export function comparePairs({ features, rows, low, high, area = null, whole = false }) {
  const digits = high >= 1000 ? 0 : 2, scale = 10 ** digits;
  const round = value => Math.sign(value) * Math.round(Math.abs(value) * scale) / scale || 0;
  const delta = high > low && low != null ? round(round(high) - round(low)) : null;
  const used = features.map(feature => ({ ...feature, name: feature.name.trim() || "Cecha", weight: asFiniteNumber(feature.weight) }))
    .filter(({ weight }) => weight > 0).map(feature => ({ ...feature, span: delta == null ? null : round(delta * feature.weight / 100) }));
  const weights = Math.round(used.reduce((sum, { weight }) => sum + weight, 0) * 100) / 100;
  const items = rows.map(({ key, row, rate }) => {
    const ratings = used.map(({ ratings: given }) => given[key] ?? "");
    // Nieruchomość analizowana lepsza od transakcji podnosi cenę, gorsza ją obniża.
    const corrections = used.map(({ subject, span }, i) => !subject || !ratings[i] || span == null ? null
      : round((Number(subject) - Number(ratings[i])) / (PAIR_RATINGS.length - 1) * span));
    const complete = corrections.length > 0 && corrections.every(value => value != null);
    const sum = complete ? round(corrections.reduce((total, value) => total + value, 0)) : null;
    return { key, row, rate: round(rate), ratings, corrections, sum, corrected: complete ? round(round(rate) + sum) : null };
  });
  const missing = rows.length < MIN_PAIRS ? "Zaznacz w tabeli co najmniej " + MIN_PAIRS + " transakcje."
    : delta == null ? "Cena maksymalna musi być wyższa od minimalnej."
    : weights !== 100 ? "Suma wag: " + plain(weights, weights % 1 ? 1 : 0) + "%. Powinna wynosić 100%."
    : items.some(({ corrected }) => corrected == null) ? "Uzupełnij oceny."
    : items.some(({ corrected }) => corrected <= 0) ? "Cena po poprawkach wychodzi ujemna. Zmień transakcje albo wagi." : "";
  const result = { features: used, items, low: round(low), high: round(high), delta, digits, whole, area, missing };
  if (missing) return result;
  const prices = items.map(({ corrected }) => corrected), average = round(mean(prices));
  return { ...result, average, min: Math.min(...prices), max: Math.max(...prices),
    value: whole ? average : area > 0 ? Math.round(average * area) : null };
}

// Dane działek pomagają ustalić oceny. Nie wchodzą do żadnego wyliczenia.
export const PLOT_FACTS = [["Wymiary działki", row => row?.plot?.text || ""], ["Przeznaczenie i strefa", planText]];
export const plotFacts = (subject, rows) => PLOT_FACTS.map(([name, read]) => ({ name, subject: read(subject), values: rows.map(read) }));

function plotTable(facts, count) {
  const row = (name, values) => [name, ...values.map(value => value || "—")];
  const mine = facts.map(({ subject }) => subject), others = Array.from({ length: count }, (_, i) => facts.map(({ values }) => values[i]));
  return ![mine, ...others].flat().some(Boolean) ? null : {
    headings: ["Działka", ...facts.map(({ name }) => name)], widths: [58, 80],
    rows: [...(mine.some(Boolean) ? [row("Analizowana", mine)] : []), ...others.map((values, i) => row("Transakcja " + (i + 1), values))],
  };
}

export const pairAmount = ({ digits, whole }, value) => plain(value, digits) + (whole ? " zł" : " zł/m²");
export const pairCorrection = ({ digits }, value) => signed(value, digits);

export function pairSummary(result) {
  const { average, min, max, area, value, whole } = result;
  return "Średnia cena po poprawkach: " + pairAmount(result, average) + " (od " + pairAmount(result, min) + " do " + pairAmount(result, max) + ")."
    + (!whole && value != null ? " Wartość: " + pairAmount(result, average) + " × " + area.toLocaleString("pl-PL", { maximumFractionDigits: 2, useGrouping: "always" }) + " m² = " + plain(value, 0) + "\u00a0zł." : "");
}

// Te same tabele trafiają do raportu PDF i Word.
export function pairReport(result, describe) {
  const { features, items, delta, low, high, whole, facts = [] } = result;
  const numbers = items.map((_, i) => String(i + 1)), money = value => pairAmount(result, value);
  return {
    title: TITLE,
    summary: pairSummary(result),
    method: "Zakres cen " + money(low) + " – " + money(high) + ", różnica " + money(delta) + ". Poprawka to różnica ocen pomnożona przez wagę cechy i tę różnicę cen. "
      + "Oceny: " + PAIR_RATINGS.map(([, name]) => name).join(", ") + "; przejście o jeden stopień to połowa zakresu cechy.",
    prices: {
      headings: ["Transakcja", "Data", whole ? "Cena" : "Cena/m²", "Poprawki", "Po poprawkach"], widths: [24, 29, 25, 29],
      rows: items.map(({ row, rate, sum, corrected }, i) => [numbers[i] + ". " + joinAddresses([String(describe(row) || "brak adresu").trim()]) + actPriceText(row),
        row.date || "brak daty", money(rate), pairCorrection(result, sum), money(corrected)]),
    },
    plots: plotTable(facts, items.length),
    corrections: {
      headings: ["Cecha", "Waga", "Moja", ...numbers], widths: [17, 27, ...numbers.map(() => 100 / numbers.length)],
      rows: features.map(({ name, weight, subject }, f) => [name, weight.toLocaleString("pl-PL") + "%", ratingName(subject),
        ...items.map(({ ratings, corrections }) => ratingName(ratings[f], numbers.length > 3) + " " + pairCorrection(result, corrections[f]))]),
    },
  };
}

export function pairSheet({ features, items, low, high, average, value, area, facts = [] }, describe) {
  const blank = (label, values) => [label, null, null, null, ...values.flatMap(item => [null, item])];
  return {
    headers: ["Cecha", "Waga", "Zakres (zł)", "Moja nieruchomość", ...items.flatMap(({ row }, i) => ["Transakcja " + (i + 1) + ": " + describe(row), "Poprawka " + (i + 1)])],
    rows: [
      blank("Data", items.map(({ row }) => row.date ?? "")),
      ...facts.map(({ name, subject, values }) => [name, null, null, subject, ...values.flatMap(value => [value, null])]),
      blank("Cena", items.map(({ rate }) => rate)),
      ...features.map(({ name, weight, span, subject }, f) => [name, weight / 100, span, ratingName(subject),
        ...items.flatMap(({ ratings, corrections }) => [ratingName(ratings[f]), corrections[f]])]),
      blank("Suma poprawek", items.map(({ sum }) => sum)),
      blank("Cena po poprawkach", items.map(({ corrected }) => corrected)),
      ["Cena minimalna", null, low], ["Cena maksymalna", null, high], ["Średnia cena po poprawkach", null, average],
      ...(area > 0 ? [["Powierzchnia (m²)", null, area]] : []), ...(value != null ? [["Wartość", null, value]] : []),
    ],
    widths: [28, 10, 16, 20, ...items.flatMap(() => [34, 16])],
  };
}
