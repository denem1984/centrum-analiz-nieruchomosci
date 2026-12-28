import assert from "node:assert/strict";
import test from "node:test";
import { comparePairs, pairReport, pairSheet, pairSummary, PAIR_FEATURES, plotFacts } from "../app/js/modules/rcn/pairs.js";

const plain = text => text.replace(/[\u00a0\u202f]/g, " ");
const item = (key, rate, more = {}) => ({ key, rate, row: { date: "2026-01-0" + key, address: "Alfa, ul. Długa " + key, comparable_rate: rate, ...more } });
const feature = (name, weight, subject, ...given) => ({ id: name, name, weight, subject, ratings: { 1: given[0], 2: given[1], 3: given[2] } });
const input = (more = {}) => ({ low: 4000, high: 6000, area: 50, rows: [item(1, 5000), item(2, 4400), item(3, 5600)],
  features: [feature("Lokalizacja", "60", "3", "2", "1", "3"), feature("Standard", "40", "2", "3", "2", "2"), feature("Kondygnacja", "", "", "", "", "")], ...more });

test("poprawka to różnica ocen razy waga i różnica cen", () => {
  const result = comparePairs(input());
  assert.equal(result.missing, "");
  assert.deepEqual([result.delta, result.features.map(({ span }) => span)], [2000, [1200, 800]]);
  assert.deepEqual(result.items.map(({ corrections, sum, corrected }) => [corrections, sum, corrected]),
    [[[600, -400], 200, 5200], [[1200, 0], 1200, 5600], [[0, 0], 0, 5600]]);
  assert.deepEqual([result.average, result.min, result.max, result.value], [5467, 5200, 5600, 273_350]);
  assert.equal(plain(pairSummary(result)), "Średnia cena po poprawkach: 5 467 zł/m² (od 5 200 zł/m² do 5 600 zł/m²). Wartość: 5 467 zł/m² × 50 m² = 273 350 zł.");
  assert.match(plain(pairSummary({ ...result, area: 1065 })), / × 1 065 m² = /);
});

test("poprawki w górę i w dół zaokrąglają się tak samo", () => {
  const { items } = comparePairs(input({ low: 1930.74, high: 12_654.67, features: [feature("A", "30", "2", "3", "1", "2"), feature("B", "70", "1", "1", "1", "1")] }));
  assert.deepEqual(items.map(({ corrections }) => corrections[0]), [-1609, 1609, 0]);
});

test("bez wag, ocen albo trzech transakcji nie ma wyniku", () => {
  const missing = more => comparePairs(input(more)).missing;
  assert.match(missing({ rows: [item(1, 5000), item(2, 4400)] }), /co najmniej 3/);
  assert.equal(missing({ features: PAIR_FEATURES.lokale.map(name => feature(name, "", "", "", "", "")) }), "Suma wag: 0%. Powinna wynosić 100%.");
  assert.equal(missing({ features: [feature("A", "80", "1", "1", "1", "1")] }), "Suma wag: 80%. Powinna wynosić 100%.");
  assert.equal(missing({ features: [feature("A", "100", "1", "1", "1", "")] }), "Uzupełnij oceny.");
  assert.equal(missing({ features: [feature("A", "100", "", "1", "1", "1")] }), "Uzupełnij oceny.");
  assert.match(missing({ low: 6000 }), /maksymalna/);
  assert.match(missing({ low: null, high: null }), /maksymalna/);
  assert.match(missing({ low: 0, high: 60_000, features: [feature("A", "100", "1", "3", "3", "3")] }), /ujemna/);
  assert.equal(missing({ features: [feature("A", "33.3", "1", "1", "1", "1"), feature("B", "33.3", "1", "1", "1", "1"), feature("C", "33.4", "1", "1", "1", "1")] }), "");
});

test("ceny gruntu liczą się z groszami, a same ceny bez mnożenia przez powierzchnię", () => {
  const land = comparePairs(input({ low: 100, high: 250.5, area: 1000, rows: [item(1, 150.123), item(2, 160), item(3, 170)], features: [feature("A", "100", "3", "2", "3", "3")] }));
  assert.deepEqual([land.items[0].corrected, land.average, land.value], [225.37, 185.12, 185_120]);
  const whole = comparePairs(input({ low: 300_000, high: 500_000, area: null, whole: true, rows: [item(1, 400_000), item(2, 400_000), item(3, 400_000)] }));
  assert.equal(whole.value, whole.average);
  assert.doesNotMatch(pairSummary(whole), /m²/);
  assert.equal(comparePairs(input({ area: null })).value, null);
});

test("raport i arkusz podają te same liczby", () => {
  const rows = [item(1, 5000, { original_price: 230_000 }), item(2, 4400), item(3, 5600)], result = comparePairs(input({ rows }));
  const report = pairReport(result, ({ address }) => address);
  assert.deepEqual(report.prices.rows[0].map(plain), ["1. Alfa, ul. Długa 1, cena z aktu 230 000 zł", "2026-01-01", "5 000 zł/m²", "+200", "5 200 zł/m²"]);
  assert.deepEqual(report.corrections.rows.map(row => row.map(plain)), [["Lokalizacja", "60%", "lepsza", "przeciętna +600", "gorsza +1 200", "lepsza 0"],
    ["Standard", "40%", "przeciętna", "lepsza −400", "przeciętna 0", "przeciętna 0"]]);
  for (const { headings, widths, rows: cells } of [report.prices, report.corrections]) {
    assert.equal(widths.length, headings.length - 1);
    assert.ok(cells.every(row => row.length === headings.length));
  }
  assert.match(plain(report.method), /4 000 zł\/m² – 6 000 zł\/m², różnica 2 000 zł\/m²/);
  const sheet = pairSheet(result, ({ address }) => address);
  assert.equal(sheet.headers.length, 10);
  assert.deepEqual(sheet.rows.find(([label]) => label === "Cena po poprawkach").filter(value => typeof value === "number"), [5200, 5600, 5600]);
  assert.deepEqual(sheet.rows.at(-1), ["Wartość", null, 273_350]);
});

test("dane działek trafiają do raportu i arkusza, a nie zmieniają wyniku", () => {
  const rows = [item(1, 5000, { plot: { text: "22 × 48 m" }, plan_use: "las", plan_zone: "SO" }), item(2, 4400, { plan_zone: "SJ" }), item(3, 5600)];
  const plain = comparePairs(input({ rows })), describe = ({ address }) => address;
  const facts = plotFacts({ plot: { text: "16 × 29 m" }, plan_zone: "SW" }, rows.map(({ row }) => row)), result = { ...plain, facts };
  const { plots, ...report } = pairReport(result, describe);
  assert.deepEqual(plots.headings, ["Działka", "Wymiary działki", "Przeznaczenie i strefa"]);
  assert.equal(plots.widths.length, 2);
  assert.deepEqual(plots.rows, [["Analizowana", "16 × 29 m", "strefa: zabudowa wielorodzinna (SW)"], ["Transakcja 1", "22 × 48 m", "las · strefa: otwarta (SO)"],
    ["Transakcja 2", "—", "strefa: zabudowa jednorodzinna (SJ)"], ["Transakcja 3", "—", "—"]]);
  const { plots: none, ...before } = pairReport(plain, describe);
  assert.equal(none, null);
  assert.deepEqual(report, before);
  assert.equal(pairReport({ ...plain, facts: plotFacts(undefined, rows.map(({ row }) => row)) }, describe).plots.rows.length, 3);
  const sheet = pairSheet(result, describe), line = sheet.rows.find(([label]) => label === "Wymiary działki");
  assert.equal(line.length, sheet.headers.length);
  assert.deepEqual([line[3], line[4]], ["16 × 29 m", "22 × 48 m"]);
  assert.equal(pairSheet(plain, describe).rows.length, sheet.rows.length - 2);
});
