import { marketKind } from "./records.js";
import { children, rate, textOf, write } from "./report-word-subject.js";

const SUBJECT_BAND = " (przedział gruntu analizowanego)";
const REST = /^Pozostałe (?:zestawy|miejscowości \(\d+\))$/;
const HEADERS = { "Średnia cena transakcji": "Średnia cena za m²", "Mediana ceny": "Mediana ceny za m²" };

const capital = text => text && text[0].toUpperCase() + text.slice(1);
// Podział na grupy jest taki sam jak w raporcie z usługi RCN.
const KEYS = {
  area: ({ area }) => !(area > 0) ? null : area < 1000 ? "do 1 000 m²" : area < 3000 ? "1 000–3 000 m²"
    : area < 10_000 ? "3 000–10 000 m²" : area < 30_000 ? "1–3 ha" : "powyżej 3 ha",
  buildings: ({ building_count: count }) => {
    const whole = Math.trunc(Number(count));
    return !(whole > 0) ? null : whole === 1 ? "1 budynek" : whole === 2 ? "2 budynki" : "3 i więcej budynków";
  },
  types: ({ building_types: types }) => capital(String(types ?? "").trim()) || null,
  market: ({ market }) => ({ pierwotny: "Rynek pierwotny", wtorny: "Rynek wtórny" })[marketKind(market)] ?? null,
  place: ({ city, gmina }) => String(city || gmina || "").trim() || null,
};

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
  return {
    count: sorted.length,
    average: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    median: sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2,
  };
}

function groupBy(records, key) {
  const groups = new Map();
  for (const record of records) {
    const name = KEYS[key](record);
    if (name == null || !(record.price_m2 > 0)) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(record.price_m2);
  }
  return groups;
}

// Zwraca wartości za m² tylko wtedy, gdy liczebność każdej grupy zgadza się z tabelą.
export function unitGroups(records, rows) {
  const names = rows.map(({ name }) => name.replace(SUBJECT_BAND, ""));
  for (const key of Object.keys(KEYS)) {
    const groups = groupBy(records, key);
    const values = names.map(name => REST.test(name)
      ? [...groups].filter(([other]) => !names.includes(other)).flatMap(([, list]) => list) : groups.get(name) ?? []);
    if (rows.length && values.every((list, index) => list.length && list.length === rows[index].count)) {
      return { key, rows: values.map((list, index) => ({ name: names[index], ...summary(list) })) };
    }
  }
  return null;
}

const quoted = ({ name, average }) => "„" + name + "” (" + rate(average) + ")";

function extremes(rows) {
  const sorted = [...rows].sort((a, b) => a.average - b.average);
  return [sorted.at(-1), sorted[0]];
}

// Zdania o najwyższej i najniższej średniej muszą wynikać z przeliczonych tabel.
export function groupTextEditor(records, found) {
  const list = [[/porównanie cen całych nieruchomości\.$/, "porównanie cen za m²."]];
  if (found.types?.length > 1) {
    const [high, low] = extremes(found.types);
    list.push([/Najwyższą średnią cenę transakcji odnotowano dla zestawu .*$/s, () =>
      "Najwyższą średnią cenę za m² odnotowano dla zestawu " + quoted(high) + ", najniższą dla " + quoted(low) + "."]);
  }
  if (found.market?.length > 1) {
    const [high, low] = extremes(found.market);
    list.push([/Wyższą średnią cenę transakcji odnotowano dla kategorii .*$/s, () =>
      "Wyższą średnią cenę za m² odnotowano dla kategorii " + quoted(high) + ", niższą dla " + quoted(low) + "."]);
  }
  if (found.market?.length === 1 && found.market[0].count < records.length) {
    list.push([/^Wszystkie transakcje dotyczą kategorii „Rynek .*$/s, "Rodzaj rynku podano dla " + found.market[0].count + " z " + records.length + " transakcji."]);
  }
  const places = found.place ? [...groupBy(records, "place")].filter(([, values]) => values.length >= 3)
    .map(([name, values]) => ({ name, ...summary(values) })) : [];
  if (places.length > 1) {
    const [high, low] = extremes(places);
    const named = ({ name, average }) => name + " (" + rate(average) + ")";
    list.push([/najwyższą średnią cenę transakcji odnotowano w miejscowości .*$/s, () =>
      "najwyższą średnią cenę za m² odnotowano w miejscowości " + named(high) + ", najniższą w miejscowości " + named(low)
        + "; różnica wynosi " + Math.round((high.average / low.average - 1) * 100) + "%."]);
  }
  return text => list.reduce((value, [from, to]) => value.replace(from, to), text);
}

export function placeUnitGroups(body, records) {
  const found = {};
  for (const table of children(body, "tbl")) {
    const [header, ...rows] = children(table, "tr").map(row => children(row, "tc"));
    if (header?.length !== 5 || !["Grupa", "Miejscowość"].includes(textOf(header[0]))) continue;
    const groups = unitGroups(records, rows.map(cells => ({ name: textOf(cells[0]), count: Number(textOf(cells[1])) })));
    if (!groups) continue;
    found[groups.key] = groups.rows;
    for (const cell of header) if (HEADERS[textOf(cell)]) write(cell, HEADERS[textOf(cell)]);
    groups.rows.forEach(({ average, median }, index) => {
      write(rows[index][3], rate(average));
      write(rows[index][4], rate(median));
    });
  }
  const edit = groupTextEditor(records, found);
  for (const node of children(body, "p")) {
    const text = textOf(node), updated = text && edit(text);
    if (updated !== text) write(node, updated);
  }
}
