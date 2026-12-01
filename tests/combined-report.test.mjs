import test from "node:test";
import assert from "node:assert/strict";
import { askingPriceReport, createCombinedReportStore, parcelReport, transactionReport } from "../app/js/location/combined-report.js";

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
  assert.equal(store.read(location).sections.length, 6);
  assert.ok(store.read(location).sections.every(({ state }) => state === "missing"));
  assert.ok(store.save(location, "gminy", result));
  store.useLocation(structuredClone(location));
  assert.equal(store.read(location).sections.find(({ id }) => id === "gminy").state, "ready");
  const other = structuredClone(location);
  other.place.simc7 = "0223456";
  store.useLocation(other);
  assert.equal(store.save(location, "gminy", result), false);
  assert.deepEqual(saved, ["gminy"]);
  assert.ok(store.read(other).sections.every(({ state }) => state === "missing"));
  unsubscribe();
  assert.ok(store.save(other, "rcn", result));
  assert.deepEqual(saved, ["gminy"]);
  store.useLocation(null);
  store.useLocation(location);
  assert.ok(store.read(location).sections.every(({ state }) => state === "missing"));
});

test("Działki zapisują obrys tylko w wybranym obrębie i oznaczają braki EGiB", () => {
  const candidate = {
    parcel: location.parcel,
    region: { code: location.district.id, name: location.district.name },
    egib: null,
    egibState: "error",
  };
  assert.equal(parcelReport(location, candidate, false).state, "partial");
  assert.match(parcelReport(location, candidate, false).rows[1], /nie powiodło się/);
  assert.equal(parcelReport(location, { ...candidate, parcel: { id: "020101_2.0001.8" } }, false), null);
  const egib = { area: "750 m²", classUse: [{ code: "RIIIb" }] };
  const ready = parcelReport(location, { ...candidate, egib, egibState: "ready" }, false);
  assert.equal(ready.state, "ready");
  assert.match(ready.rows.join("\n"), /750 m².*\n.*RIIIb/);
});

test("RCN i Oferty rozróżniają braki i liczą ceny w odrębnych próbach", () => {
  const params = { city: "Łąki Testowe", teryt: "020101", street: "Przykładowa", date_from: "2025-01-01" };
  const stats = { count: 4, price_m2_count: 3, avg_price_m2: 5200, median_price_m2: 5000 };
  const labels = { property: "lokale", rateLabel: "Ceny transakcyjne", source: "RCN" };
  const transactions = transactionReport(location, params, stats, labels);
  assert.equal(transactions.state, "partial");
  assert.match(transactions.rows.join(" "), /Ceny transakcyjne.*mediana 5000 zł\/m²/);
  assert.equal(transactionReport(location, { ...params, teryt: "022202" }, stats, labels), null);
  assert.equal(transactionReport(location, params, { count: 0, price_m2_count: 0 }, labels).state, "empty");
  const offers = askingPriceReport({
    place: location.place, propertyType: "mieszkanie", count: 2, radius: 1, areaFilter: "bez filtra powierzchni",
    unitPrices: { count: 2, median: 6000, mean: 6150 }, failedSources: 0, limitedRadiusSources: 0,
  });
  assert.equal(offers.state, "ready");
  assert.match(offers.rows.join(" "), /Ceny ofertowe.*mediana 6000 zł\/m²/);
});
