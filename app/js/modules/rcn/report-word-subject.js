import { storeyFactor } from "./built-unit.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const UNIT_AREA = {
  usable: "powierzchni użytkowej budynków",
  footprint: "powierzchni zabudowy",
  converted: "powierzchni przeliczonej",
};
const VALUE = "Wartość nieruchomości analizowanej";

const decimal = (value, digits, options) => value.toLocaleString("pl-PL",
  { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always", ...options });
export const rate = value => decimal(value, value >= 1000 ? 0 : 2) + "\u00a0zł/m²";
const signed = (value, digits) => decimal(value, digits, { signDisplay: "exceptZero" }) + "%";
const area = value => value.toLocaleString("pl-PL", { maximumFractionDigits: 2 });

// Wartość nieruchomości analizowanej dzielimy przez tę samą jednostkę co ceny transakcji.
export function compareSubject({ unit, value, unitArea, footprint, floors, rates, average, median }) {
  if (!UNIT_AREA[unit] || ![value, unitArea, average, median].every(number => number > 0) || !rates.length) return null;
  const own = value / unitArea;
  const lower = rates.filter(item => item < own).length, higher = rates.filter(item => item > own).length;
  return {
    unit, unitArea, own, average, median, lower, higher, count: rates.length,
    min: Math.min(...rates), max: Math.max(...rates),
    toMedian: (own / median - 1) * 100, toAverage: (own / average - 1) * 100,
    percentile: Math.round((lower + (rates.length - lower - higher) / 2) / rates.length * 100),
    formula: unit === "converted" && storeyFactor(floors) > 1 ? area(footprint) + " m² × " + area(floors) + " × 0,8" : "",
  };
}

function relation(difference, noun, equal) {
  const text = decimal(Math.abs(difference), 1);
  return text === "0,0" ? "równa " + equal : (difference > 0 ? "wyższa" : "niższa") + " od " + noun + " o " + text + "%";
}

export function subjectTextEditor(result) {
  const { unit, own, median, average, toMedian, toAverage, percentile } = result;
  const subject = "Cena nieruchomości analizowanej za m² " + UNIT_AREA[unit];
  const list = [
    [/^WARTOŚĆ ANALIZOWANA$/, "CENA M² ANALIZOWANA"],
    [/^MEDIANA CEN TRANSAKCJI$/, "MEDIANA CEN M²"],
    [/^(Analizę nieruchomości gruntowej zabudowanej .*) Mediana cen transakcji wynosi .*$/s, (_, start) =>
      start + " Mediana ceny za m² " + UNIT_AREA[unit] + " wynosi " + rate(median) + ", a średnia " + rate(average) + "."],
    [/^Cena całej nieruchomości w przeliczeniu na 1 m² .* wynosi średnio .*$/s, ""],
    [/^Wartość nieruchomości analizowanej \([^)]*\) .*median.*$/s, () =>
      subject + " (" + rate(own) + ") jest " + relation(toMedian, "mediany transakcji (" + rate(median) + ")", "medianie transakcji") + "."],
    [/^Wartość nieruchomości analizowanej jest wyższa niż cena w .*$/s, () =>
      subject + " jest wyższa niż w " + percentile + "% transakcji porównawczych."],
    [/^Wartość nieruchomości analizowanej jest .*średni.*$/s, () =>
      subject + " jest " + relation(toMedian, "mediany transakcji", "medianie transakcji") + " i "
        + relation(toAverage, "średniej", "średniej") + "."],
    [/^Wartość nieruchomości analizowanej porównano .*$/s,
      "Wartość nieruchomości analizowanej podzielono przez jej powierzchnię porównawczą, ustaloną tak samo jak dla transakcji. "
        + "Otrzymaną cenę za m² porównano z medianą i średnią cen za m² transakcji oraz wskazano jej pozycję w rozkładzie."],
  ];
  return text => list.reduce((value, [from, to]) => value.replace(from, to), text);
}

// Tabele z percentylem porównują nieruchomość ze zbiorem transakcji.
export function subjectRow(result, label) {
  const { own, median, average, min, max, lower, higher, count, toMedian, toAverage, percentile } = result;
  return {
    [VALUE]: ["Cena za m² nieruchomości analizowanej", rate(own)],
    "Mediana cen transakcji": ["Mediana cen za m² transakcji", rate(median)],
    "Mediana cen transakcji porównawczych": ["Mediana cen za m² transakcji", rate(median)],
    "Średnia cena transakcji porównawczych": ["Średnia cena za m² transakcji", rate(average)],
    "Zakres cen transakcji": ["Zakres cen za m² transakcji", rate(min) + " – " + rate(max)],
    "Transakcje o niższej cenie": ["Transakcje o niższej cenie za m²", lower + " z " + count],
    "Transakcje o wyższej cenie": ["Transakcje o wyższej cenie za m²", higher + " z " + count],
    "Odchylenie od mediany": [label, signed(toMedian, 2)],
    "Odchylenie od średniej": [label, signed(toAverage, 2)],
    "Pozycja w rozkładzie (percentyl)": [label, String(percentile)],
    "Pozycja w rozkładzie cen (percentyl)": [label, String(percentile)],
  }[label];
}

const amount = value => decimal(value, 0) + "\u00a0zł";
export const similarText = ({ value, low, high, count }) => amount(value) + " (przedział " + amount(low) + " – " + amount(high) + ", podobne domy: " + count + ")";

export function subjectFacts({ unit, unitArea, own, formula, similar }) {
  return [
    ["Powierzchnia porównawcza", area(unitArea) + " m² " + UNIT_AREA[unit] + (formula ? " (" + formula + ")" : "")],
    ["Cena za m² " + UNIT_AREA[unit], rate(own)],
    ...(similar ? [["Wartość według podobnych domów", similarText(similar)]] : []),
  ];
}

export const children = (node, name) => Array.from(node.children).filter(child => child.localName === name);
export const textOf = node => node.textContent.trim();

export function write(node, text) {
  Array.from(node.getElementsByTagNameNS(word, "t")).forEach((run, index) => { run.textContent = index ? "" : text; });
}

export function placeSubjectComparison(body, result) {
  const edit = subjectTextEditor(result);
  for (const table of children(body, "tbl")) {
    const rows = children(table, "tr").map(row => ({ row, cells: children(row, "tc") }));
    const compares = rows.some(({ cells }) => cells.length === 2 && textOf(cells[0]).endsWith("(percentyl)"));
    // Dane nieruchomości: pod wartością dochodzi powierzchnia porównawcza i cena za m².
    const details = rows.some(({ cells }) => cells.length === 2 && textOf(cells[0]) === "Ulica / obszar");
    for (const { row, cells } of rows) {
      if (compares && cells.length === 2) {
        subjectRow(result, textOf(cells[0]))?.forEach((text, index) => write(cells[index], text));
      } else if (details && textOf(cells[0]) === VALUE) {
        const added = subjectFacts(result).map(texts => {
          const copy = row.cloneNode(true);
          children(copy, "tc").forEach((cell, index) => write(cell, texts[index]));
          return copy;
        });
        row.after(...added);
      } else if (cells.some(cell => textOf(cell).startsWith("WARTOŚĆ ANALIZOWANA"))) {
        for (const cell of cells) {
          const [title, value] = children(cell, "p");
          const text = { "WARTOŚĆ ANALIZOWANA": rate(result.own), "MEDIANA CEN TRANSAKCJI": rate(result.median),
            "ODCHYLENIE OD MEDIANY": signed(result.toMedian, 1) }[title && textOf(title)];
          if (text && value) write(value, text);
        }
      }
    }
  }
  for (const node of Array.from(body.getElementsByTagNameNS(word, "p"))) {
    const text = textOf(node), updated = text && edit(text);
    if (updated === text) continue;
    if (updated) write(node, updated);
    else if (node.parentNode === body) node.remove();
  }
}
