import assert from "node:assert/strict";
import test from "node:test";
import { actPriceText, originalRate, priceTrend, readUpdate, updateMethod, updateRates, updateText } from "../app/js/modules/rcn/price-update.js";
import { qualificationFacts, rcnTransactionHeaders, rcnTransactionRows, selectRcnRates, wordExportRecords } from "../app/js/modules/rcn/rates.js";
import { priceChartText, reportTextEditor } from "../app/js/modules/rcn/report-word-text.js";

const day = offset => new Date(Date.UTC(2025, 0, 1) + offset * 86_400_000).toISOString().slice(0, 10);
const plain = text => text.replace(/[\u00a0\u202f]/g, " ");
const row = (date, rate, more = {}) => ({ date, rate_class: "confirmed", rate_reason: "", price: rate * 100, comparable_rate: rate, price_m2: rate,
  rate_price: rate * 100, rate_area: 100, market: "wtorny", ...more });

test("puste pole, zero i liczby spoza zakresu nie zmieniają cen", () => {
  for (const value of ["", "0", "abc", "-51", "101", null]) assert.equal(readUpdate(value, "2026-01-01"), null);
  assert.equal(readUpdate("5", ""), null);
  assert.deepEqual(readUpdate("-3.5", "2026-01-01"), { percent: -3.5, date: "2026-01-01" });
});

test("cena rośnie proporcjonalnie do liczby dni, a cena z aktu zostaje", () => {
  const [old, later, unpriced] = updateRates([row("2025-01-01", 5000, { building_price_m2: 5000, land_price_m2_aux: null }), row("2026-07-02", 5000),
    { date: "2025-01-01", rate_class: "excluded", rate_reason: "mixed_act", comparable_rate: null }], { percent: 10, date: "2026-01-01" });
  assert.equal(Math.round(old.comparable_rate), 5500);
  assert.equal(Math.round(old.rate_price), 550_000);
  assert.deepEqual([old.price, old.original_price, originalRate(old), old.price_m2, old.building_price_m2, old.land_price_m2_aux],
    [500_000, 500_000, 5000, old.comparable_rate, old.comparable_rate, null]);
  assert.ok(later.comparable_rate < 5000);
  assert.equal(unpriced.rate_reason, "mixed_act");
  assert.equal(plain(actPriceText(old)), ", cena z aktu 500 000 zł");
  assert.equal(actPriceText(row("2025-01-01", 5000)), "");
});

test("transakcja bez daty nie wchodzi do statystyk po aktualizacji", () => {
  const [undated, tooOld] = updateRates([row(null, 5000), row("2020-01-01", 5000)], { percent: -50, date: "2026-01-01" });
  for (const item of [undated, tooOld]) assert.deepEqual([item.rate_class, item.rate_reason, item.price_m2], ["excluded", "update_unknown", null]);
});

test("trend podaje roczną zmianę względem średniej ceny", () => {
  // Od 4500 do 5500 zł w dwa lata, średnio 5000 zł: 10% rocznie.
  const rows = Array.from({ length: 21 }, (_, i) => row(day(i * 36.5 | 0), 4500 + 50 * i));
  const trend = priceTrend(rows);
  assert.deepEqual([trend.count, trend.percent], [21, 10]);
  assert.ok(trend.low <= 10 && trend.high >= 10 && trend.high - trend.low < 1);
  // Po przyjęciu zmiany trend nadal liczy się z cen z aktów.
  assert.equal(priceTrend(updateRates(rows, { percent: 10, date: "2027-01-01" })).percent, 10);
});

test("rosnący udział droższego rynku pierwotnego nie udaje wzrostu cen", () => {
  const rows = Array.from({ length: 24 }, (_, i) => row(day(i * 30), 5000)).concat(Array.from({ length: 12 }, (_, i) => row(day(360 + i * 30), 9000, { market: "pierwotny" })));
  assert.equal(priceTrend(rows).percent, 0);
});

test("mała próba albo krótki okres nie dają trendu", () => {
  assert.equal(priceTrend([]), null);
  assert.equal(priceTrend(Array.from({ length: 9 }, (_, i) => row(day(i * 60), 5000 + i))), null);
  assert.equal(priceTrend(Array.from({ length: 30 }, (_, i) => row(day(i * 5), 5000 + i))), null);
});

const updated = unit => {
  const rows = updateRates([1, 2, 3].map(n => row("2025-01-01", 4000 + 1000 * n, { built_unit: unit })), { percent: 10, date: "2026-01-01" });
  return { ...selectRcnRates(rows), update: { percent: 10, date: "2026-01-01", count: 31, median: 6000 } };
};

test("pliki podają cenę po aktualizacji i cenę z aktu", () => {
  const analysis = updated("usable");
  assert.equal(Math.round(analysis.active.median), 6600);
  assert.equal(updateText(analysis.update), "na 01.01.2026, +10% rocznie (z 31 transakcji)");
  assert.ok(qualificationFacts(analysis).some(([label, value]) => label === "Mediana przed aktualizacją" && plain(value) === "6000 zł/m²" || plain(String(value)) === "6 000 zł/m²"));
  const headers = rcnTransactionHeaders(analysis), [first] = rcnTransactionRows(analysis, true);
  assert.equal(headers.length, first.length);
  assert.deepEqual([headers.at(-1), first.at(-1), first[4], Math.round(first[6])], ["Stawka przed aktualizacją (zł/m²)", 5000, 500_000, 5500]);
  const whole = updated("none"), [price] = rcnTransactionRows(whole, true);
  assert.deepEqual([rcnTransactionHeaders(whole).at(-1), Math.round(price.at(-1)), price[4]], ["Cena po aktualizacji (zł)", 550_000, 500_000]);
  const [record] = wordExportRecords(analysis, true);
  assert.ok(Math.abs(record.price / record.price_m2 - 100) < 1e-6);
});

test("Word opisuje aktualizację, a wykres nazywa ceny cenami z aktów", () => {
  const base = "Analizę oparto na transakcjach z Rejestru.";
  for (const kind of ["flats", "land", "built"]) {
    assert.match(reportTextEditor({ kind, unit: kind === "built" ? "usable" : "", update: updated("usable").update })(base), /zaktualizowano na 01\.01\.2026, przyjmując zmianę \+10% rocznie, wyliczoną z trendu cen 31 transakcji/);
    assert.doesNotMatch(reportTextEditor({ kind, unit: kind === "built" ? "usable" : "" })(base), /zaktualizowano/);
  }
  assert.equal(reportTextEditor({ kind: "land", update: updated("usable").update })("Analizę nieruchomości gruntowej przeprowadzono na podstawie 3 transakcji. Średnia cena wynosi 5 zł/m²."),
    "Analizę nieruchomości gruntowej przeprowadzono na podstawie 3 transakcji. Ceny zaktualizowano na 01.01.2026, +10% rocznie (z 31 transakcji). Średnia cena wynosi 5 zł/m².");
  assert.doesNotMatch(updateMethod({ percent: 5, date: "2026-01-01", count: null }, ""), /wyliczoną|Mediana/);
  const series = { trend: [{ label: "", first: 5000, second: 5500 }] };
  assert.equal(priceChartText(series, { unit: "zł/m²", updated: true }).caption, "Średnia i mediana ceny m² z aktów w czasie");
  assert.equal(priceChartText(series, { unit: "zł/m²" }).caption, "Średnia i mediana ceny m² w czasie");
});
