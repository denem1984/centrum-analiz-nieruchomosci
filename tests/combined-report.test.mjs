import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { askingPriceReport, createCombinedReportStore, distanceText, parcelReport, rateComparison, reportComparisonRows, subjectDistance, transactionReport } from "../app/js/location/combined-report.js";
import { createCombinedPdf } from "../app/js/modules/raport/pdf.js";
import { loadTransactionBasemap, transactionMapLayout } from "../app/js/modules/raport/transaction-map.js";

const plain = value => value.replace(/[\u00a0\u202f]/g, " ");
const location = {
  version: "2", source: "start", kind: "dzialka", match: "exact",
  voivodeship: { code: "02", name: "Testowe" },
  powiat: { code: "0201", name: "Testowy" },
  gmina: { terc7: "0201012", name: "Testowa", kind: 2 },
  place: { simc7: "0123456", name: "Łąki Testowe" },
  district: { id: "020101_2.0001", name: "Testowy" },
  parcel: { id: "020101_2.0001.10/4" },
};

test("raport gromadzi weryfikację i pięć modułów dla tego samego kontekstu i odrzuca spóźniony wynik", () => {
  const store = createCombinedReportStore();
  const saved = [];
  const unsubscribe = store.subscribe((id) => saved.push(id));
  const result = { state: "ready", source: "Dane przykładowe", rows: ["Dane testowe."] };
  assert.equal(store.read(null), null);
  store.useLocation(location);
  assert.deepEqual(store.read(location).sections, []);
  assert.ok(store.save(location, "gminy", result));
  store.useLocation(structuredClone(location));
  assert.equal(store.read(location).sections.find(({ id }) => id === "gminy").state, "ready");
  assert.ok(store.save(location, "oferty", result));
  store.remove(location, "oferty");
  assert.deepEqual(store.read(location).sections.map(({ id }) => id), ["gminy"]);
  const other = structuredClone(location);
  other.place.simc7 = "0223456";
  store.useLocation(other);
  assert.equal(store.save(location, "gminy", result), false);
  assert.deepEqual(saved, ["gminy", "oferty", "oferty"]);
  assert.deepEqual(store.read(other).sections, []);
  unsubscribe();
  assert.ok(store.save(other, "rcn", { ...result, state: "empty" }));
  assert.deepEqual(store.read(other).sections.map(({ id, state }) => [id, state]), [["rcn", "empty"]]);
  assert.deepEqual(saved, ["gminy", "oferty", "oferty"]);
  store.useLocation(null);
  store.useLocation(location);
  assert.deepEqual(store.read(location).sections, []);
});

test("PDF zbiorczy drukuje tabele i wykresy bez statusów i komunikatów aplikacji", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const text = [];
  function RecordingPdf(options) {
    const doc = new jsPDF(options);
    const write = doc.text;
    doc.text = (...args) => { text.push(String(args[0])); return write.apply(doc, args); };
    return doc;
  }
  const store = createCombinedReportStore();
  store.useLocation(location);
  store.save(location, "oferty", askingPriceReport({
    place: location.place, propertyType: "mieszkanie", count: 2, radius: 1, areaFilter: "bez filtra powierzchni",
    unitPrices: { count: 2, median: 6000, mean: 6150 }, failedSources: 2, limitedRadiusSources: 1,
    priceBands: { unit: [{ lower: 5500, upper: 6500, count: 2 }] },
  }));
  const report = store.read(location);
  assert.equal(report.sections[0].state, "partial");
  assert.match(report.sections[0].notices.join(" "), /Niedostępne portale 2.*ograniczonym promieniem 1/);
  createCombinedPdf(RecordingPdf, font.toString("base64"), report);
  const file = text.join(" ");
  assert.match(file, /Mediana ofertowa/);
  assert.match(file, /Liczba ofert według stawki/);
  assert.doesNotMatch(file, /Dane niepełne|Niedostępne portale|ograniczonym promieniem/);
});

test("Działki zapisują obrys tylko w wybranym obrębie i oznaczają braki EGiB", () => {
  const candidate = {
    parcel: location.parcel,
    region: { code: location.district.id, name: location.district.name },
    egib: null,
    egibState: "error",
  };
  assert.equal(parcelReport(location, candidate, false).state, "partial");
  assert.match(parcelReport(location, candidate, false).notices[0], /nie powiodło się/);
  assert.equal(parcelReport(location, { ...candidate, parcel: { id: "020101_2.0001.8" } }, false), null);
  const egib = { area: "750 m²", classUse: [{ code: "RIIIb" }] };
  const ready = parcelReport(location, { ...candidate, egib, egibState: "ready" }, false);
  assert.equal(ready.state, "ready");
  assert.equal(Object.fromEntries(ready.facts).Powierzchnia, "750 m²");
  assert.equal(Object.fromEntries(ready.facts).Klasoużytki, "RIIIb");
});

test("RCN i Oferty rozróżniają braki i liczą ceny w odrębnych próbach", () => {
  const params = { city: "Łąki Testowe", teryt: "020101", street: "Przykładowa", date_from: "2025-01-01" };
  const stats = { count: 4, price_m2_count: 3, avg_price_m2: 5200, median_price_m2: 5000 };
  const labels = { property: "lokale", rateLabel: "Ceny transakcyjne", source: "RCN" };
  const transactions = transactionReport(location, params, stats, labels);
  assert.equal(transactions.state, "partial");
  const limited = transactionReport(location, params, stats, { ...labels, fallback: true, limited: true });
  assert.equal(Object.fromEntries(limited.facts).Zakres, "gmina Testowa");
  const town = { ...location, gmina: { terc7: "0201011", name: "Testowa", kind: 1 } };
  assert.equal(Object.fromEntries(transactionReport(town, { area_admin_level: "gmina", gmina_teryt6: "020101" }, stats, labels).facts).Zakres, "miasto Testowa");
  assert.match(limited.notices.join(" "), /ograniczony limitem/);
  assert.doesNotMatch(limited.rows.join(" "), /limit|rozszerzyło/);
  assert.equal(plain(Object.fromEntries(transactions.facts)["Mediana transakcyjna"]), "5 000 zł/m²");
  assert.equal(transactionReport(location, { ...params, teryt: "022202" }, stats, labels), null);
  assert.equal(transactionReport(location, params, { count: 0, price_m2_count: 0 }, labels).state, "empty");
  const offers = askingPriceReport({
    place: location.place, propertyType: "mieszkanie", count: 2, radius: 1, areaFilter: "bez filtra powierzchni",
    unitPrices: { count: 2, median: 6000, mean: 6150 }, failedSources: 0, limitedRadiusSources: 0,
    priceBands: { unit: [{ lower: 5500, upper: 6000, count: 1 }, { lower: 6000, upper: 6500, count: 1 }] },
  });
  assert.equal(offers.state, "ready");
  assert.equal(plain(Object.fromEntries(offers.facts)["Mediana ofertowa"]), "6 000 zł/m²");
  assert.equal(Object.fromEntries(offers.facts)["Analizowana nieruchomość"], undefined);
  assert.equal(plain(Object.fromEntries(offers.facts).Zakres), location.place.name + " · mieszkanie · promień 1 km");
  const local = askingPriceReport({ place: location.place, propertyType: "Lokal użytkowy", count: 0, radius: 0, areaFilter: "", unitPrices: { count: 0 }, priceBands: { unit: [] },
    failedSources: 0, limitedRadiusSources: 0 });
  assert.equal(Object.fromEntries(local.facts).Zakres, location.place.name + " · lokal użytkowy");
  assert.deepEqual(offers.chart.rows.map(({ label, value }) => [plain(label), value]), [
    ["5 500 – 6 000 zł/m²", 1], ["6 000 – 6 500 zł/m²", 1],
  ]);
});

test("mapa i wykres korzystają z tej samej próby RCN, a porównanie wymaga rzeczywistej stawki", () => {
  const rows = [
    { lat: 53.1, lon: 21, address: "ul. Testowa 4", comparable_rate: 7000 },
    { lat: 53.1, lon: 21, address: "ul. Testowa 4", comparable_rate: 7500 },
    { lat: 53.11, lon: 21.02, address: "ul. Żółta 6", comparable_rate: 9500 },
    { address: "bez współrzędnych", comparable_rate: 8000 },
  ];
  const stats = { count: 4, price_m2_count: 4, avg_price_m2: 8000, median_price_m2: 7750,
    min_price_m2: 7000, max_price_m2: 9500, avg_area: 40,
    avg_transaction_value: 320000, min_transaction_value: 280000, max_transaction_value: 380000 };
  const result = transactionReport(location, { city: location.place.name, teryt: "020101" }, stats,
    { property: "lokale", rateLabel: "Ceny", records: rows, subjectRate: 7200 });
  assert.equal(result.chart.rows.reduce((total, row) => total + row.value, 0), 4);
  assert.equal(result.map.points.length, 2);
  assert.deepEqual(result.map.points.map(({ address, count }) => [address, count]), [["ul. Testowa 4", 2], ["ul. Żółta 6", 1]]);
  // Bez jednostki porównawczej raport podaje same ceny transakcji.
  const analysis = { unit: "none", rows, records: rows, active: { average: 320000, median: 300000, notice: "" } };
  const whole = transactionReport(location, { city: location.place.name, teryt: "020101" }, { ...stats, min_price_m2: 280000, max_price_m2: 380000 },
    { property: "domy", rateLabel: "Ceny całych transakcji", analysis, built: true, records: rows.map(row => ({ ...row, comparable_rate: 300000 })), subjectRate: 400000,
      averages: { title: "Średnie wg ulic", column: "Ulica", entries: [{ street: "Testowa", count: 4, avg_price_m2: 320000.4, difference: 0 }] } });
  assert.equal(Object.fromEntries(whole.facts)["Mediana ceny transakcji"], (300000).toLocaleString("pl") + " zł");
  assert.deepEqual([whole.comparison.title, whole.comparison.unit, whole.map.unit], ["Cena na tle średniej", " zł", " zł"]);
  assert.doesNotMatch(JSON.stringify([whole.facts, whole.chart, whole.averages, whole.nearest]), /zł\/m²|[Cc]ena\/m²/);
  const described = transactionReport(location, { city: location.place.name, teryt: "020101" }, stats,
    { property: "działki", rateLabel: "Ceny", records: rows, describe: () => "Alfa, dz. 1" });
  assert.deepEqual(described.map.points.map(({ address }) => address), ["Alfa, dz. 1", "Alfa, dz. 1"]);
  const plan = transactionMapLayout(result.map.points);
  assert.equal(plan.labels.length, 2);
  assert.deepEqual(plan.tiles.map(tile => tile.url), [9146, 9147, 9148, 9149].flatMap(x => [5328, 5329]
    .map(y => "https://tile.openstreetmap.org/14/" + x + "/" + y + ".png")));
  assert.equal(Object.fromEntries(result.facts)["Średnia powierzchnia"], "40 m²");
  const houses = Object.fromEntries(transactionReport(location, { city: location.place.name, teryt: "020101" }, { ...stats, avg_area: 700, avg_unit_area: 120 },
    { property: "grunt zabudowany", rateLabel: "Ceny", records: rows, built: true }).facts);
  assert.equal(houses["Średnia powierzchnia porównawcza"], "120 m²");
  assert.equal(houses["Średnia powierzchnia gruntu"], "700 m²");
  assert.ok(Math.abs(result.comparison.difference + 10) < 0.0001);
  assert.equal(rateComparison(null, 7200), null);
  assert.doesNotMatch(JSON.stringify(result.facts), /Potwierdzona|Niepotwierdzona|Wykluczona|Stawki w statystykach|Zakres analizy|n=\d/);
});

test("adresy z jednego punktu mapy mają wspólną ulicę i kolejne numery", () => {
  const cases = [
    [["Alfa, ul. Aleja Lipowa, 26", "Alfa, ul. Aleja Lipowa, 8", "Alfa, ul. Aleja Lipowa, 18-26"], "Alfa, Aleja Lipowa 8, 18-26, 26"],
    [["Alfa, ul. Długa, 2A", "Alfa, ul. Krótka, 1", "Alfa, ul. Długa, 2"], "Alfa, ul. Długa 2, 2A · Alfa, ul. Krótka 1"],
    [["Alfa, ul. Długa"], "Alfa, ul. Długa"],
    [["Alfa, 12"], "Alfa 12"],
    [["ul. Placowa, 3"], "ul. Placowa 3"],
    [["Alfa, ul. Rynek Testowy, 5", "Alfa, ul. Szosa Testowa, 133F"], "Alfa, Rynek Testowy 5 · Alfa, Szosa Testowa 133F"],
    [["Alfa, ul. Rynek, 5", "Alfa, ul. Zaułek Mały, 2"], "Alfa, Rynek 5 · Alfa, Zaułek Mały 2"],
    [["Alfa, ul. Rynek, 5, lok. 3"], "Alfa, Rynek, 5, lok. 3"],
    [["Alfa, ul. Rynkowa, 5", "Alfa, ul. Szosowa, 1"], "Alfa, ul. Rynkowa 5 · Alfa, ul. Szosowa 1"],
    [["Alfa, ul. Długa, 13,13A", "Alfa, ul. Długa, 13"], "Alfa, ul. Długa 13, 13A"],
    [["Alfa, ul. Długa, 1a,b"], "Alfa, ul. Długa 1a,b"],
    [["Alfa, bud. 300, lok. 20", "Alfa, bud. 300, lok. 8", "Alfa, bud. 301, lok. 1"], "Alfa, bud. 300, lok. 8, 20 · Alfa, bud. 301, lok. 1"],
    [["Alfa, bud. 300"], "Alfa, bud. 300"],
    [["Alfa, dz. 14/1, bud. 1, lok. 129", "Alfa, dz. 14/1, bud. 1, lok. 5", "Alfa, dz. 14/1, bud. 2, lok. 5"],
      "Alfa, dz. 14/1, bud. 1, lok. 5, 129 · Alfa, dz. 14/1, bud. 2, lok. 5"],
    [["Alfa, dz. 14/1", "Alfa, dz. 14/2, 15"], "Alfa, dz. 14/1 · Alfa, dz. 14/2, 15"],
    [Array.from({ length: 9 }, (_, i) => "Alfa, bud. 300, lok. " + (i + 1)), "Alfa, bud. 300"],
    [["Beta, dz. 302/4, 302/7", "Beta, dz. 5"], "Beta, dz. 302/4, 302/7 · Beta, dz. 5"],
  ];
  for (const [addresses, expected] of cases) {
    const { map } = transactionReport(location, { city: location.place.name, teryt: "020101" }, { count: 1, price_m2_count: 1 },
      { property: "lokale", rateLabel: "Ceny", records: addresses.map(address => ({ lat: 53.1, lon: 21, address })) });
    assert.deepEqual(map.points.map(({ address }) => address), [expected]);
  }
});

test("tabela pod mapą podaje średnią cenę za m² dla każdego punktu", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const written = rates => {
    const text = [], store = createCombinedReportStore();
    store.useLocation(location);
    store.save(location, "rcn", transactionReport(location, { city: location.place.name, teryt: "020101" }, { count: 3, price_m2_count: 3 },
      { property: "lokale", rateLabel: "Ceny", records: rates.map((comparable_rate, i) =>
        ({ lat: i < 2 ? 53.1 : 53.2, lon: 21, address: i < 2 ? "Alfa, 1" : "Beta, 2", comparable_rate })) }));
    createCombinedPdf(function (options) {
      const doc = new jsPDF(options), write = doc.text;
      doc.text = (...args) => { text.push(String(args[0])); return write.apply(doc, args); };
      return doc;
    }, font.toString("base64"), store.read(location));
    return text.join("|").replace(/[\u00a0\u202f]/g, " ");
  };
  assert.match(written([7000, 8000, 9500]), /Transakcje\|Śr\. cena\/m²\|1 +Alfa 1\|2\|7 500 zł\/m²\|2 +Beta 2\|1\|9 500 zł\/m²/);
  assert.match(written([7000, null, null]), /1 +Alfa 1\|2\|7 000 zł\/m²\|2 +Beta 2\|1\|—/);
  assert.doesNotMatch(written([null, null, null]), /Śr\. cena/);
});

test("mapa zaznacza analizowaną nieruchomość tylko dla działki, ulicy lub adresu", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const written = extra => {
    const at = { ...location, ...extra }, text = [], store = createCombinedReportStore();
    store.useLocation(at);
    store.save(at, "rcn", transactionReport(at, { city: location.place.name, teryt: "020101" }, { count: 1, price_m2_count: 1 },
      { property: "lokale", rateLabel: "Ceny", records: [{ lat: 53.1, lon: 21, address: "Alfa, 1", comparable_rate: 7000 }] }));
    createCombinedPdf(function (options) {
      const doc = new jsPDF(options), write = doc.text;
      doc.text = (...args) => { text.push(String(args[0])); return write.apply(doc, args); };
      return doc;
    }, font.toString("base64"), store.read(at));
    return text.join("|");
  };
  const street = { simc7: "0123456", ulic5: "00001", name: "ul. Testowa", number: "5" };
  const point = role => ({ role, crs: "EPSG:4326", lat: 53.12, lon: 21.02 });
  assert.match(written({ point: point("parcel") }), /Nieruchomość analizowana · Działka 020101_2\.0001\.10\/4/);
  assert.match(written({ point: point("address"), street }), /Nieruchomość analizowana · Łąki Testowe, ul\. Testowa 5/);
  assert.match(written({ point: point("street"), street }), /Punkt orientacyjny ulicy · Łąki Testowe/);
  assert.doesNotMatch(written({ point: point("area") }), /analizowana|orientacyjny/);
  assert.doesNotMatch(written({}), /analizowana|orientacyjny/);

  const points = [{ lat: 53, lon: 21, count: 9, address: "Alfa 1" }, { lat: 53.05, lon: 21.05, count: 1, address: "Alfa 2" }];
  const near = transactionMapLayout(points, [53, 21.0001]);
  assert.deepEqual(near.labels.map(({ address }) => address), ["Alfa 2"]);
  const far = transactionMapLayout(points, [53.5, 21.9]);
  assert.ok(far.subject.x > 0 && far.subject.x < far.width && far.subject.y > 0 && far.subject.y < far.height);
  assert.equal(transactionMapLayout(points).subject, null);
});

test("najbliższe transakcje mają odległość od adresu lub działki", () => {
  const at = role => ({ ...location, point: { role, crs: "EPSG:4326", lat: 53, lon: 21 }, street: { name: "ul. Testowa", number: "5" } });
  const table = (records, { role = "address", built = false } = {}) => {
    const store = createCombinedReportStore();
    const result = transactionReport(at(role), { city: location.place.name, teryt: "020101" },
      { count: records.length, price_m2_count: records.length, avg_price_m2: 7500 }, { property: "lokale", rateLabel: "Ceny", records, built });
    store.useLocation(location);
    assert.equal(store.save(location, "rcn", result), true);
    return store.read(location).sections[0].nearest ?? null;
  };
  const flat = (step, extra) => ({ lat: 53 + step / 1000, lon: 21, address: "Alfa, ul. Długa, " + step, date: "2026-01-01",
    rate_area: 50, area: 60, price: 400000, comparable_rate: 8000.4, rate_class: "confirmed", ...extra });
  const flats = table([flat(20), flat(3), flat(3, { date: "2026-05-01", comparable_rate: 142.79 }), flat(1, { rate_class: "excluded" }),
    flat(2, { comparable_rate: null }), flat(1, { lat: null })]);
  assert.deepEqual(flats.headings, ["Adres", "Odległość", "Data", "Powierzchnia", "Cena/m²"]);
  assert.deepEqual(flats.rows.map(row => row.map(plain)), [
    ["Alfa, ul. Długa 3", "334 m", "2026-05-01", "50 m²", "142,79 zł/m²"],
    ["Alfa, ul. Długa 3", "334 m", "2026-01-01", "50 m²", "8 000 zł/m²"],
    ["Alfa, ul. Długa 20", "2,2 km", "2026-01-01", "50 m²", "8 000 zł/m²"],
  ]);
  assert.equal(flats.summary, undefined);
  const many = table(Array.from({ length: 15 }, (_, i) => flat(i + 1, { comparable_rate: i < 10 ? 8000 + i * 100 : 1000 })));
  assert.equal(many.rows.length, 10);
  assert.equal(plain(many.summary), "Średnia z tych transakcji: 8 450 zł/m² (+13% od średniej z całej analizy)");
  const whole = Array.from({ length: 15 }, (_, i) => flat(i + 1, { comparable_rate: null }));
  assert.equal(table(whole, { built: true }).summary, undefined);
  const houses = table([flat(3, { comparable_rate: null, rate_class: "unconfirmed", act_parcels_area_total_m2: 900 })], { role: "parcel", built: true });
  assert.deepEqual([houses.headings.slice(3), houses.rows[0].slice(3).map(plain)], [["Pow. gruntu", "Cena"], ["900 m²", "400 000 zł"]]);
  assert.equal(table([flat(3)], { role: "street" }), null);
  assert.equal(table([flat(3)], { role: "area" }), null);
  assert.equal(table([]), null);
});

test("tabela podobnych domów zastępuje najbliższe transakcje i pokazuje wyliczenie wartości", () => {
  const house = (step, extra) => ({ lat: 53 + step / 1000, lon: 21, address: "Alfa, ul. Długa, " + step, date: "2026-01-01",
    rate_area: 149.74, price: 1_100_000, comparable_rate: 7346, rate_class: "confirmed", ...extra });
  const table = (role, rows) => transactionReport({ ...location, point: { role, crs: "EPSG:4326", lat: 53, lon: 21 }, street: { name: "ul. Testowa", number: "5" } },
    { city: location.place.name, teryt: "020101" }, { count: 40, price_m2_count: 40, avg_price_m2: 7500, similar: { rows, area: 150, rate: 9000.5, value: 1_350_075 } },
    { property: "grunt zabudowany", rateLabel: "Ceny", records: rows, built: true }).nearest;
  const near = table("address", [house(3), house(20, { lat: null })]);
  // Powierzchnia gruntu jest tylko informacją przy adresie.
  assert.match(plain(table("address", [house(3, { act_parcels_area_total_m2: 900.4 })]).rows[0][0]), /3, grunt 900 m²$/);
  assert.deepEqual(near.headings, ["Adres", "Odległość", "Data", "Pow. porówn.", "Cena", "Cena/m²"]);
  assert.deepEqual(near.rows.map(row => row.map(plain)), [
    ["Alfa, ul. Długa 3", "334 m", "2026-01-01", "149,74 m²", "1 100 000 zł", "7 346 zł/m²"],
    ["Alfa, ul. Długa 20", "—", "2026-01-01", "149,74 m²", "1 100 000 zł", "7 346 zł/m²"],
  ]);
  assert.equal(near.widths.length, near.headings.length - 1);
  assert.equal(plain(near.summary), "Mediana 9 000,5 zł/m² × 150 m² = 1 350 075 zł");
  const area = table("area", Array.from({ length: 20 }, (_, i) => house(i, { rate_area: 180 - i })));
  assert.equal(area.title, "Podobne domy użyte do wyliczenia wartości · 15 z 20");
  assert.equal(plain(area.rows[0][2]), "161 m²");
  assert.deepEqual([area.headings.length, area.widths.length, area.rows.length], [5, 4, 15]);
});

test("odległość w tabeli RCN liczy się tylko od adresu lub działki", () => {
  const at = role => ({ ...location, point: { role, crs: "EPSG:4326", lat: 53, lon: 21 }, street: { name: "ul. Testowa", number: "5" } });
  for (const role of ["address", "parcel"]) {
    const distanceOf = subjectDistance(at(role));
    assert.equal(distanceOf({ lat: 53, lon: 21 }), 0);
    assert.equal(distanceText(distanceOf({ lat: "53.003", lon: "21" })).replace(/\s/g, " "), "334 m");
    assert.equal(distanceOf({ lat: null, lon: null }), null);
  }
  for (const place of [at("street"), at("area"), location, null, undefined]) assert.equal(subjectDistance(place), null);
});

test("numery na mapie dostają najpierw punkty z największą liczbą transakcji", () => {
  const points = Array.from({ length: 20 }, (_, i) => ({ lat: 53 + Math.floor(i / 5) * 0.03, lon: 21 + i % 5 * 0.05, count: i + 1, address: "Alfa " + (i + 1) }));
  const { labels, points: drawn } = transactionMapLayout([...points, { lat: 53.09, lon: 21.2001, count: 19, address: "Alfa obok" }]);
  assert.deepEqual(labels.map(({ number, count }) => [number, count]), Array.from({ length: 12 }, (_, i) => [i + 1, 20 - i]));
  assert.ok(labels.every(({ address }) => address !== "Alfa obok"));
  assert.equal(drawn.length, 21);
  const equal = transactionMapLayout(points.slice(0, 3).map(point => ({ ...point, count: 1 })));
  assert.deepEqual(equal.labels.map(({ address }) => address), ["Alfa 1", "Alfa 2", "Alfa 3"]);
});

test("kilka skrajnych stawek nie rozciąga przedziałów wykresu", () => {
  const bars = rates => transactionReport(location, { city: location.place.name, teryt: "020101" },
    { count: rates.length, price_m2_count: rates.length }, { property: "działki", rateLabel: "Ceny",
      records: rates.map(comparable_rate => ({ comparable_rate })) }).chart.rows.map(({ label, value }) => [label.replace(/\s/g, " "), value]);
  const usual = Array.from({ length: 60 }, (_, i) => 1001 + i * 6.5);
  const wide = bars([10, ...usual, 1450, 9000]);
  assert.deepEqual([wide[0], wide.at(-1)], [["poniżej 1 000 zł/m²", 1], ["1 400 zł/m² i więcej", 2]]);
  assert.deepEqual(wide.slice(1, -1).map(([label]) => label).slice(0, 2), ["1 000 – 1 050 zł/m²", "1 050 – 1 100 zł/m²"]);
  assert.equal(wide.reduce((sum, [, value]) => sum + value, 0), 63);
  assert.equal(bars(usual).some(([label]) => /poniżej|więcej/.test(label)), false);
  assert.deepEqual(bars([100, 100, 100]), [["100 zł/m²", 3]]);
});

test("średnie wg obrębów mają w raporcie najwyżej 10 pozycji", async () => {
  const entries = Array.from({ length: 12 }, (_, i) => ({ street: "Obręb " + (i + 1), count: 30 - i, avg_price_m2: 100 + i, difference: (i - 1) / 10 }));
  const report = averages => transactionReport(location, { city: location.place.name, teryt: "020101" },
    { count: 3, price_m2_count: 3 }, { property: "działki", rateLabel: "Ceny", averages });
  const section = report({ title: "Średnie wg obrębów", column: "Obręb", entries });
  let drawn = 0;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  section.priceTrend = { title: "Mediana ceny m² w czasie", text: "Mediana wzrosła.", image: () => { drawn += 1; return new Uint8Array(png); } };
  assert.equal(section.averages.title, "Średnie wg obrębów · 10 z 12");
  assert.equal(section.averages.rows.length, 10);
  assert.deepEqual(section.averages.rows.slice(0, 3).map(row => row[3]), ["−10%", "0%", "+10%"]);
  assert.equal(report({ title: "T", column: "K", entries: entries.slice(0, 2) }).averages.title, "T");
  assert.equal(report(null).averages, null);

  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const store = createCombinedReportStore(), text = [];
  store.useLocation(location);
  store.save(location, "rcn", section);
  assert.equal(drawn, 0);
  createCombinedPdf(function (options) {
    const doc = new jsPDF(options), write = doc.text;
    doc.text = (...args) => { text.push(String(args[0])); return write.apply(doc, args); };
    return doc;
  }, font.toString("base64"), store.read(location));
  assert.match(plain(text.join("|")), /10 z 12\|Obręb\|Transakcje\|Śr\. cena\/m²\|Różnica od średniej\|Obręb 1\|30\|100 zł\/m²\|−10%\|.*Mediana ceny m² w czasie\|Mediana wzrosła\./);
  assert.equal(drawn, 1);
});

test("pełny załącznik działki jest po części rynkowej i nie drukuje ograniczeń", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const store = createCombinedReportStore();
  store.useLocation(location);
  const offers = { state: "ready", offers: [{ location: "Wybrane ogłoszenie", priceM2: 8100 }] };
  store.save(location, "oferty", offers);
  store.save(location, "rcn", { state: "ready", facts: [["Średnia cena transakcji", "320 000 zł"]] });
  const appendix = { parcels: [{ id: "020101_2.0001.99", fields: [["Powierzchnia", "45 m²"]], notices: ["Treść kontrolna"] }],
    snapshots: [], unitReport: { address: "Ulica Żółta 10 · lokal 3", climateTitle: "Klimada", climate: ["Powódź 2/5"], energy: ["SCHE/TEST"] } };
  store.save(location, "dzialki", { state: "ready", appendix });
  appendix.parcels.length = 0;
  const text = [];
  function RecordingPdf(options) {
    const doc = new jsPDF(options);
    const write = doc.text;
    doc.text = (...args) => { text.push(String(args[0])); return write.apply(doc, args); };
    return doc;
  }
  const doc = createCombinedPdf(RecordingPdf, font.toString("base64"), store.read(location));
  assert.ok(doc.getNumberOfPages() >= 2);
  assert.match(text.join(" "), /Średnia cena transakcji.*Wybrane ogłoszenie.*Analiza działki.*Działka 020101_2\.0001\.99.*Lokal mieszkalny.*Powódź 2\/5.*SCHE\/TEST/);
  assert.doesNotMatch(text.join(" "), /Treść kontrolna|Raport o nieruchomości|Rozkład nieruchomości podobnych|Podobieństwo gmin/);
  // Dane lokalu z części „Weryfikacja nieruchomości” nie powtarzają się przy działce.
  store.save(location, "verification", { state: "ready", facts: [["Powódź", "2/5"]], rows: ["SCHE/TEST"] });
  text.length = 0;
  createCombinedPdf(RecordingPdf, font.toString("base64"), store.read(location));
  assert.match(text.join(" "), /Ulica Żółta 10 · lokal 3.*Weryfikacja nieruchomości.*SCHE\/TEST.*Działka 020101_2\.0001\.99/);
  assert.doesNotMatch(text.join(" "), /Lokal mieszkalny|Klimada/);
  assert.equal(text.filter(line => line === "SCHE/TEST").length, 1);
});

test("tabela cech w porównaniu parami nie dzieli się między strony", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  let moved = 0;
  for (let filler = 4; filler < 16; filler += 1) {
    const store = createCombinedReportStore(), pages = [];
    store.useLocation(location);
    store.save(location, "rcn", { state: "ready", facts: Array.from({ length: filler }, (_, i) => ["Pozycja " + i, "1"]), pairs: {
      title: "Porównanie parami", prices: { headings: ["Transakcja", "Po poprawkach"], rows: [["1. Alfa", "8 000 zł/m²"]] },
      corrections: { headings: ["Cecha", "Waga", "1"], rows: ["A", "B", "C", "D"].map(name => ["Cecha " + name, "25%", "przeciętna 0"]) },
      method: "Metoda", summary: "Podsumowanie" } });
    createCombinedPdf(function (options) {
      const pdf = new jsPDF(options), write = pdf.text;
      pdf.text = (...args) => { (pages[pdf.getCurrentPageInfo().pageNumber] ??= []).push(plain(String(args[0]))); return write.apply(pdf, args); };
      return pdf;
    }, font.toString("base64"), store.read(location));
    const at = name => pages.findIndex(page => page?.includes(name));
    assert.ok(at("Cecha A") > 0);
    assert.equal(at("Cecha A"), at("Cecha D"), "wiersze przed tabelą: " + filler);
    if (at("Porównanie parami") !== at("Cecha A")) moved += 1;
  }
  assert.ok(moved > 0, "próba obejmuje przejście tabeli na następną stronę");
});

test("kwoty od 1000 zł są bez groszy, a oferty pokazują wyliczenie stawki nieruchomości", () => {
  const { facts, comparison } = askingPriceReport({
    place: location.place, propertyType: "dom", count: 3, radius: 10, areaFilter: "bez filtra powierzchni",
    unitPrices: { count: 3, median: 4260.71, mean: 4386.81 }, totalPrices: { count: 3, mean: 684125.4 }, failedSources: 0, limitedRadiusSources: 0,
    subject: { price: 620000, area: 140 }, subjectRate: 620000 / 140,
  });
  const shown = Object.fromEntries(facts.map(([label, value]) => [label, plain(value)]));
  assert.equal(shown["Mediana ofertowa"], "4 261 zł/m²");
  assert.equal(shown["Średnia cena oferty"], "684 125 zł");
  assert.equal(shown["Analizowana nieruchomość"], "620 000 zł ÷ 140 m² = 4 429 zł/m²");
  assert.deepEqual(reportComparisonRows(comparison).map(row => plain(row[2])), ["4 387 zł/m²", "4 429 zł/m²", "+1%"]);
  assert.equal(reportComparisonRows(rateComparison(401.93, 355.56))[2][2], "−11,5%");
  assert.equal(reportComparisonRows(rateComparison(401.93, 355.56))[1][2], "355,56 zł/m²");
  assert.equal(reportComparisonRows(rateComparison(10000, 9999))[2][2], "0%");
});

test("z długiej listy ofert raport pokazuje 30 najbliższych powierzchni, a statystyki obejmują wszystkie", async () => {
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const all = Array.from({ length: 1031 }, (_, i) => ({ location: "Oferta " + i, source: "Portal", area: i ? 20 + i / 10 : null, price: 500000, priceM2: 5000 + i }));
  const make = (offers, subject) => askingPriceReport({ place: location.place, propertyType: "mieszkanie", count: offers.length, radius: 0, areaFilter: "", offers, subject,
    unitPrices: { count: offers.length, median: 5500, mean: 5515 }, failedSources: 0, limitedRadiusSources: 0 });
  const report = make(all, { price: 0, area: 48 });
  assert.equal(report.offers.length, 30);
  assert.equal(report.offers[0].area, 48);
  assert.ok(report.offers.every(({ area }) => Math.abs(area - 48) <= 1.5));
  assert.equal(plain(report.offersTitle), "Oferty najbliższe powierzchni 48 m² · 30 z 1 031");
  assert.equal(plain(Object.fromEntries(report.facts)["Wybrane oferty"]), "1 031");
  const byRate = make(all, { price: 0, area: 0 });
  assert.equal(byRate.offers[0].priceM2, 5500);
  assert.match(byRate.offersTitle, /najbliższe mediany/);
  const short = make(all.slice(0, 30), { area: 48 });
  assert.deepEqual(short.offers, all.slice(0, 30));
  assert.equal(short.offersTitle, undefined);

  const store = createCombinedReportStore(), printed = [];
  store.useLocation(location);
  store.save(location, "oferty", report);
  const doc = createCombinedPdf(function (options) {
    const pdf = new jsPDF(options), write = pdf.text;
    pdf.text = (...args) => { printed.push(plain(String(args[0]))); return write.apply(pdf, args); };
    return pdf;
  }, font.toString("base64"), store.read(location));
  assert.ok(printed.includes("Oferty najbliższe powierzchni 48 m² · 30 z 1 031"));
  assert.ok(doc.getNumberOfPages() <= 3);
});

test("PDF ma jedną numerację stron, a krótkie bloki wypełniają miejsce przed mapą", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==";
  const at = { ...location, point: { role: "parcel", crs: "EPSG:4326", lat: 53, lon: 21 } };
  const rows = Array.from({ length: 30 }, (_, i) => ({ lat: 53 + Math.floor(i / 5) * 0.03, lon: 21 + i % 5 * 0.05, address: "Alfa, ul. Długa, " + (i + 1),
    date: "2026-01-01", rate_area: 50, price: 400000, comparable_rate: 7000 + i * 100, rate_class: "confirmed" }));
  const store = createCombinedReportStore();
  store.useLocation(at);
  store.save(at, "rcn", transactionReport(at, { city: at.place.name, teryt: "020101" }, { count: 30, price_m2_count: 30, avg_price_m2: 8450 },
    { property: "lokale", rateLabel: "Ceny", records: rows, subjectRate: 8000 }));
  const planDrawing = { id: location.parcel.id, image, source: "GUGiK / Geoportal" };
  const view = { image, width: 900, height: 600, layers: ["OpenStreetMap"], attributions: "OpenStreetMap", notices: [], legends: [], planDrawing };
  store.save(at, "dzialki", { state: "ready", appendix: { snapshots: [view, view], unitReport: null,
    parcels: [{ id: location.parcel.id, planDrawing, fields: [["Powierzchnia", "450 m²"], ["Plan ogólny gminy (POG)", "UCHWALONY: Plan A\nStrefa 1SJ\n\nPROJEKT: Plan B"]] }] } });
  const pages = [];
  const doc = createCombinedPdf(function (options) {
    const pdf = new jsPDF(options), write = pdf.text;
    pdf.text = (...args) => { (pages[pdf.getCurrentPageInfo().pageNumber] ??= []).push(plain(String(args[0]))); return write.apply(pdf, args); };
    return pdf;
  }, font.toString("base64"), store.read(at));
  const count = doc.getNumberOfPages(), printed = pages.slice(1).map(page => page.join("|"));
  assert.deepEqual(printed.map(page => page.match(/\d+ \/ \d+$/)?.[0]), Array.from({ length: count }, (_, i) => (i + 1) + " / " + count));
  assert.ok(printed.slice(1).every(page => page.startsWith("Centrum Analiz Nieruchomości|Raport zbiorczy|")));
  const pageOf = label => printed.findIndex(page => page.includes(label));
  assert.ok(pageOf("Najbliższe transakcje") < pageOf("Rozmieszczenie adresów transakcji"));
  assert.ok(pageOf("Widok mapy 1") >= pageOf("Działka " + location.parcel.id + "|Pozycja"));
  assert.equal(pageOf("Widok mapy 2"), count - 1);
  assert.equal(printed.join("|").split("Rysunek planu miejscowego z obrysem działki").length, 2, "rysunek planu jest raz, przy danych działki");
  assert.equal(printed.join("|").split("Typowe oznaczenie linii zabudowy").length, 2, "opis linii zabudowy jest raz");
  // Każdy plan zaczyna się w osobnym wierszu.
  assert.match(printed.join("|"), /\|UCHWALONY: Plan A\|Strefa 1SJ\|PROJEKT: Plan B\|/);
});

test("raport podaje postęp uzupełniania danych, dopóki moduł nie skończy", () => {
  const store = createCombinedReportStore();
  let progress = "Uzupełniam dane domów: 1 z 2.";
  store.useLocation(location);
  assert.equal(store.pending(), "");
  store.save(location, "oferty", { state: "ready", source: "Test" });
  store.save(location, "rcn", { state: "partial", source: "Test", pending: () => progress });
  assert.equal(store.pending(), progress);
  progress = "";
  assert.equal(store.pending(), "");
  progress = "Uzupełniam dane domów: 0 z 5.";
  store.useLocation(null);
  assert.equal(store.pending(), "");
});

test("podkład mapy transakcji ponawia nieudany kafelek jeden raz", async t => {
  let drawn = 0, broken = false;
  const asked = new Map();
  t.mock.method(globalThis, "fetch", async url => {
    asked.set(url, (asked.get(url) ?? 0) + 1);
    if (url === "b" && (broken || asked.get(url) === 1)) throw new TypeError("Failed to fetch");
    return new Response("x");
  });
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() { drawn += 1; } }), toDataURL: () => "obraz" }) };
  globalThis.createImageBitmap = async () => ({ close() {} });
  t.after(() => { delete globalThis.document; delete globalThis.createImageBitmap; });
  const layout = { width: 1, height: 1, tiles: ["a", "b"].map(url => ({ url, x: 0, y: 0 })) };
  const signal = new AbortController().signal;
  assert.equal(await loadTransactionBasemap(layout, signal), "obraz");
  assert.equal(drawn, 2);
  assert.deepEqual([...asked.values()], [1, 2]);
  broken = true;
  assert.equal(await loadTransactionBasemap(layout, signal), null);
  assert.equal(asked.get("b"), 4);
});
