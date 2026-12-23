import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { excludeExtremes } from "../app/js/modules/rcn/built-unit.js";
import { withoutOutliers } from "../app/js/modules/rcn/collect.js";
import { HOME_BUILDINGS, homesOnly, priceChartConfig, priceSeries } from "../app/js/modules/rcn/price-chart.js";
import { selectRcnRates } from "../app/js/modules/rcn/rates.js";
import { planLabel, prepareRcnRecords, reviewRcnRows } from "../app/js/modules/rcn/records.js";

const month = (index) => (2021 + Math.floor(index / 12)) + "-" + String(index % 12 + 1).padStart(2, "0");
const many = (months, perMonth, make = () => ({})) => Array.from({ length: months }, (_, m) =>
  Array.from({ length: perMonth }, (_, i) => ({ date: month(m) + "-10", market: "wtorny", rate: 5000 + m * 100 + i, ...make(m, i) }))).flat();
const value = record => record.rate;
const texts = { money: v => v + " zł", number: String, unit: "zł/m²" };

test("rynek pierwotny i wtórny mają osobne linie, a liczba transakcji obejmuje oba", () => {
  const rows = many(12, 10, (m, i) => i < 5 ? {} : { market: "pierwotny", rate: 9000 });
  const series = priceSeries(rows, { value });
  assert.equal(series.unit, "month");
  assert.deepEqual(series.lines.map(line => [line.label, line.values[0]]), [["Rynek wtórny", 5002], ["Rynek pierwotny", 9000]]);
  assert.deepEqual(series.counts, Array(12).fill(10));
  assert.deepEqual(priceSeries(many(12, 10), { value }).lines.map(({ label }) => label), ["Średnia", "Mediana"]);
});

test("wybrana ulica ma własną linię liczoną tą samą miarą co pozostałe", () => {
  const picked = { label: "Ulica: Testowa", test: row => row.street === "Testowa" };
  const own = (rows) => priceSeries(rows, { value, picked }).lines.map(line => [line.label, line.measure, line.values[0], line.values[1]]).slice(2);
  // Trzy transakcje na miesiąc: 5000, 5001 i 5008; w drugim miesiącu tylko dwie.
  const street = (m, i) => ({ street: i < (m === 1 ? 2 : 3) ? "Testowa" : "Inna", rate: i === 2 ? 5008 : 5000 + i });
  assert.deepEqual(own(many(12, 6, street)), [["Ulica: Testowa", "średnia", 5003, null]]);
  const markets = many(12, 12, (m, i) => ({ ...street(m, i), market: i % 2 ? "pierwotny" : "wtorny" }));
  assert.deepEqual(own(markets), [["Ulica: Testowa", "mediana", 5001, null]]);
  assert.deepEqual(own(many(12, 6, (m, i) => ({ street: i ? "Inna" : "Testowa" }))), [["Ulica: Testowa", "średnia", null, null]]);
  assert.deepEqual(own(many(12, 6)), []);
  assert.equal(priceSeries(many(12, 6, street), { value, picked, average: false }).lines.at(-1).measure, "mediana");
  const series = priceSeries(markets, { value, picked }), { data, options } = priceChartConfig(series, texts);
  assert.equal(data.datasets.at(-1).label, "Liczba transakcji");
  assert.equal(options.plugins.tooltip.callbacks.label({ dataset: data.datasets[2], datasetIndex: 2, dataIndex: 0, raw: 5001 }), "Ulica: Testowa (mediana): 5001 zł · transakcje: 3");
  assert.deepEqual(series.trend, priceSeries(markets, { value }).trend);
});

test("każda transakcja wybranej ulicy ma kropkę, a podpowiedź podaje ceny, gdy linia nie ma punktu", () => {
  const picked = { label: "Ulica: Testowa", test: row => row.street === "Testowa" };
  const rows = many(12, 6, (m, i) => m === 1 && i < 2 ? { street: "Testowa", date: "2021-02-" + (i ? "28" : "01"), rate: 3000 + i } : {});
  const series = priceSeries(rows, { value, picked }), config = priceChartConfig(series, texts);
  assert.deepEqual(series.dots.map(dot => [dot.period, dot.value]), [[1, 3000], [1, 3001]]);
  assert.equal(series.dots[0].x, 0.5);
  assert.ok(series.dots[1].x > 1.3 && series.dots[1].x < 1.5);
  assert.deepEqual([config.options.scales.y.suggestedMin, config.options.scales.y.suggestedMax], [3000, 3001]);
  const { afterBody } = config.options.plugins.tooltip.callbacks;
  assert.deepEqual([afterBody([{ dataIndex: 1 }]), afterBody([{ dataIndex: 0 }]), afterBody([])], ["Ulica: Testowa: 3000 zł, 3001 zł", "", ""]);
  assert.equal(config.plugins.length, 1);
  assert.deepEqual(priceChartConfig(priceSeries(rows, { value }), texts).plugins, []);
});

test("przy małej liczbie transakcji okres jest dłuższy", () => {
  assert.equal(priceSeries(many(48, 1), { value }).unit, "year");
  assert.equal(priceSeries(many(48, 2), { value }).unit, "quarter");
  assert.deepEqual(priceSeries(many(24, 4), { value, land: true }).labels.slice(0, 2), ["I kw. 2021", "II kw. 2021"]);
  assert.equal(priceSeries(many(12, 1), { value, land: true }).unit, "quarter");
  assert.deepEqual(priceSeries([], { value }).labels, []);
});

test("okres bez transakcji zostaje przerwą, a nie zerem", () => {
  const rows = many(12, 6).filter(row => !row.date.startsWith("2021-05"));
  const series = priceSeries(rows, { value });
  assert.equal(series.labels[4], "2021-05");
  assert.equal(series.counts[4], 0);
  assert.equal(series.lines[0].values[4], null);
});

test("niepełny pierwszy i ostatni okres są przerywane", () => {
  const rows = many(12, 6);
  const partial = range => { const list = priceSeries(rows, { value, ...range }).partial; return [list[0], list[5], list.at(-1)]; };
  assert.deepEqual(partial({}), [false, false, true]);
  assert.deepEqual(partial({ dateTo: "2021-12-20" }), [false, false, true]);
  assert.deepEqual(partial({ dateFrom: "2021-01-01", dateTo: "2021-12-31" }), [false, false, false]);
  assert.deepEqual(partial({ dateFrom: "2021-01-08", dateTo: "2021-12-31" }), [true, false, false]);
  assert.deepEqual(partial({ dateFrom: "2020-06-15", dateTo: "2021-12-31" }), [false, false, false]);
  const { borderDash } = priceChartConfig(priceSeries(rows, { value }), texts).data.datasets[0].segment;
  assert.equal(borderDash({ p0DataIndex: 9, p1DataIndex: 10 }), undefined);
  assert.ok(borderDash({ p0DataIndex: 10, p1DataIndex: 11 }));
});

test("ceny i liczba transakcji mają osobne pola wykresu", () => {
  const { data, options } = priceChartConfig(priceSeries(many(12, 6), { value }), { ...texts, average: false });
  assert.deepEqual(data.datasets.map(({ label, yAxisID }) => [label, yAxisID]), [["Mediana", "y"], ["Liczba transakcji", "n"]]);
  assert.equal(options.scales.y.stack, options.scales.n.stack);
  assert.equal(priceChartConfig(priceSeries([], { value }), texts).options.plugins.title.display, true);
});

test("wykres domów pomija akty na same garaże i lokale użytkowe", () => {
  const act = (...codes) => ({ building_type_codes: codes });
  const homes = [act("mieszkalny"), act("mieszkalny", "transportuILacznosci"), act("gospodarczy", "mieszkalny"), act("mieszkalny", "pozostaleNiemieszkalne")];
  assert.deepEqual(homesOnly([...homes, act("transportuILacznosci"), act("mieszkalny", "handlowoUslugowy"), {}]), homes);
  assert.equal(homesOnly([act("mieszkalny"), act("biurowy")]), null);
});

test("wzrost cen nie usuwa transakcji z nowszych lat", () => {
  const year = (name, base) => Array.from({ length: 40 }, (_, i) => ({ date: name + "-05-01", price_m2: base + i }));
  const rows = [...year("2021", 5000), ...year("2022", 5000), ...year("2023", 5000), ...year("2026", 9000), { date: "2026-06-01", price_m2: 30_000 }];
  assert.equal(withoutOutliers(rows).length, 160);
  const land = [...year("2021", 100), ...year("2026", 900)].map(row => ({ ...row, rate_class: "confirmed", comparable_rate: row.price_m2 }));
  land.push({ date: "2026-01-01", rate_class: "confirmed", comparable_rate: 100_000 });
  assert.equal(excludeExtremes(land, row => row.comparable_rate).filter(row => row.rate_class === "excluded").length, 1);
});

test("akt z kilkoma działkami daje jedną stawkę z całej powierzchni", () => {
  const act = {
    transaction_id: "akt-1", local_id: "999901_1.0001.1, 999901_1.0001.2", date: "2026-01-05", price: 100_000, area: 1000, area_unit: "geometria_m2",
    ownership_share: "1/1", parcel_count: 2, plan_use: "budownictwoMieszkanioweJednorodzinne;terenDrogWewnetrznych",
    act_rate_status: "confirmed", act_rate_reason: "", act_price_total_pln: 100_000, act_price_scope: "homogeneous", act_has_mixed_components: false,
    act_components_complete: true, transaction_scope_complete: true, act_parcels_count: 2, act_parcels_area_total_m2: 1000,
    act_premises_count: 0, act_buildings_count: 0, act_rate_price_pln: 100_000, act_rate_area_m2: 1000, unit_price_basis: "act_price_over_parcels",
  };
  const analysis = selectRcnRates(reviewRcnRows(prepareRcnRecords([act], "grunt_niezabudowany"), "grunt_niezabudowany"));
  assert.deepEqual(analysis.records.map(row => [row.comparable_rate, row.area]), [[100, 1000]]);
  assert.equal(planLabel(act.plan_use), "mieszkaniowe jednorodzinne, drogi wewnętrzne");
});

test("grunt zabudowany domyślnie obejmuje domy z garażem i budynkami gospodarczymi", async () => {
  const view = await readFile(new URL("../app/js/modules/rcn/view.html", import.meta.url), "utf8");
  const options = view.match(/<select id="building_type">[\s\S]*?<\/select>/)[0];
  assert.deepEqual([...options.matchAll(/<option selected value="([^"]*)"/g)].map(match => match[1]), [HOME_BUILDINGS]);
  assert.match(HOME_BUILDINGS, /^only:mieszkalny\+/);
});
