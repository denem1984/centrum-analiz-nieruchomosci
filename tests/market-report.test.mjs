import test from "node:test";
import assert from "node:assert/strict";
import { isStartCity, matchOffersReport, offersPlace, saveOffersReport, saveSelectedOffersReport, summarizeOffers } from "../app/js/location/market-report.js";
import { offerReportContent } from "../app/js/modules/rcn/report-word-offers.js";

const location = {
  place: { name: "Nowa Wieś", simc7: "0123456", terc7: "0201015" },
  gmina: { terc7: "0201013" },
  powiat: { name: "Powiat testowy" },
  voivodeship: { name: "dolnośląskie" },
};
const params = { layer: "lokale", function: "mieszkalna", city: "Nowa Wieś", teryt: "020101",
  street: "Testowa", date_from: "2024-01-01", date_to: "2026-10-31" };
const result = {
  offers: [
    { price: 250_000, priceM2: 5000, url: "https://example.com/test" },
    { price: 500_000, priceM2: 10_000 },
    { price: null, priceM2: Infinity },
  ],
  sources: [{ radiusSupported: false }, { appliedRadius: 5 }, { failed: true }],
};
const query = { propertyType: "mieszkanie", radius: 5, filterLabel: "pow. 50–80 m²" };
const summary = summarizeOffers(result, query, offersPlace(location), { demo: false, now: new Date("2026-11-28T10:00:00Z") });

test("streszczenie ofert zachowuje filtry i pomija brakujące ceny w statystykach", () => {
  assert.equal(summary.place.teryt, "0201015");
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.totalPrices, { count: 2, mean: 375_000, median: 375_000 });
  assert.deepEqual(summary.unitPrices, { count: 2, mean: 7500, median: 7500 });
  assert.equal(summary.failedSources, 1);
  assert.equal(summary.limitedRadiusSources, 1);
  assert.equal(JSON.stringify(summary).includes("example.com"), false);
});

test("zgodność raportu zależy od wyszukania RCN, SIMC, TERC, typu i trybu danych", () => {
  const scope = { location, params, records: 2, demo: false, offers: summary };
  assert.equal(matchOffersReport(scope).offers, summary);
  assert.match(matchOffersReport({ ...scope, records: 0 }).reason, /transakcje RCN/);
  assert.match(matchOffersReport({ ...scope, params: { ...params, area_admin_level: "gmina" } }).reason, /dla miejscowości/);
  assert.match(matchOffersReport({ ...scope, demo: true }).reason, /wyszukaj Oferty/);
  assert.match(matchOffersReport({ ...scope, offers: { ...summary, count: 0 } }).reason, /nie zwróciło/);
  assert.match(matchOffersReport({ ...scope, offers: { ...summary, propertyType: "dom" } }).reason, /typu „mieszkanie”/);
  for (const place of [{ ...summary.place, simc: "0123457" }, { ...summary.place, teryt: "0201014" }]) {
    assert.match(matchOffersReport({ ...scope, offers: { ...summary, place } }).reason, /innej miejscowości/);
  }
  assert.match(matchOffersReport({ ...scope, params: { ...params, function: "inna" } }).reason, /lokale mieszkalne/);
  const grounds = { ...params, layer: "dzialki", land_record_mode: "unbuilt_land" };
  assert.ok(matchOffersReport({ ...scope, params: grounds, offers: { ...summary, propertyType: "działka" } }).offers);
  const built = { ...grounds, land_record_mode: "built_land", building_type: "only:mieszkalny" };
  assert.ok(matchOffersReport({ ...scope, params: built, offers: { ...summary, propertyType: "dom" } }).offers);
  const homes = { ...built, building_type: "only:mieszkalny+gospodarczy+transportuILacznosci+pozostaleNiemieszkalne" };
  assert.ok(matchOffersReport({ ...scope, params: homes, offers: { ...summary, propertyType: "dom" } }).offers);
  assert.match(matchOffersReport({ ...scope, params: { ...built, building_type: "mieszkalny" } }).reason, /wyłącznie/);
});

test("miasto wybrane w Start jako cała gmina łączy oferty miasta z transakcjami całej gminy", () => {
  const cityLocation = { ...location, place: undefined, gmina: { terc7: "0201011", name: "Testowo" } };
  const cityPlace = { name: "Testowo", simc: "0000001", teryt: "0201011" };
  const scope = { location: cityLocation, params: { ...params, city: "", teryt: "", area_admin_level: "gmina", gmina_teryt6: "020101" },
    records: 2, demo: false, offers: { ...summary, place: cityPlace } };
  assert.ok(matchOffersReport(scope).offers);
  assert.match(matchOffersReport({ ...scope, offers: { ...summary, place: { ...cityPlace, name: "Inne" } } }).reason, /innej miejscowości/);
  assert.match(matchOffersReport({ ...scope, params: { ...scope.params, gmina_teryt6: "020102" } }).reason, /dla miasta/);
  const mixed = { ...cityLocation, gmina: { terc7: "0201043", name: "Testowo" } };
  assert.match(matchOffersReport({ ...scope, location: mixed }).reason, /Ustal miejscowość/);

  assert.equal(isStartCity(cityLocation, cityPlace), true);
  assert.equal(isStartCity({ gmina: { terc7: "0201044", name: "Testowo" } }, { ...cityPlace, teryt: "0201044" }), true);
  assert.equal(isStartCity({ gmina: { terc7: "0201022", name: "Testowo" } }, { ...cityPlace, teryt: "0201022" }), false);
  assert.equal(isStartCity(location, cityPlace), false);
  assert.equal(isStartCity(null, cityPlace), false);
});

test("tekst dodatku rozdziela ceny, zasięg, filtry i liczebności", () => {
  const report = offerReportContent(summary, params);
  const text = JSON.stringify(report);
  assert.match(text, /Wszystkie wyniki · 3 oferty po usunięciu duplikatów/);
  assert.deepEqual(report.prices[1].slice(0, 2), ["Cena za m² (zł/m²)", "2"]);
  assert.match(text, /promień 5 km · pow\. 50–80 m²/);
  const near = JSON.stringify(offerReportContent({ ...summary, propertyType: "Lokal użytkowy", radius: 0 }, params));
  assert.match(near, /"lokal użytkowy · /);
  assert.match(near, /"pow\. 50–80 m²"/);
  assert.doesNotMatch(near, /promień/);
  assert.match(text, /2024-01-01 – 2026-10-31 · ulica lub opis Testowa/);
  assert.match(text, /osobnych prób/);
  assert.doesNotMatch(text, /niedostępne|ograniczonym promieniem|Sprawdź/);
  assert.doesNotMatch(text, /https?:/);
});

test("Word może użyć statystyk wybranych ofert, a nowe wyszukiwanie kasuje wybór", () => {
  const context = { location, params, records: 2, demo: false };
  saveOffersReport(summary);
  try {
    assert.equal(matchOffersReport(context).selectedOffers, undefined);

    saveSelectedOffersReport([result.offers[0], result.offers[2]]);
    const { offers, selectedOffers } = matchOffersReport(context);
    assert.equal(offers.count, 3);
    assert.equal(offers.unitPrices.median, 7500);
    assert.equal(selectedOffers.count, 2);
    assert.deepEqual(selectedOffers.unitPrices, { count: 1, mean: 5000, median: 5000 });
    assert.deepEqual(selectedOffers.totalPrices, { count: 1, mean: 250_000, median: 250_000 });
    const report = offerReportContent(selectedOffers, params);
    const text = JSON.stringify(report);
    assert.match(text, /Tylko zaznaczone · 2 z 3 wyników/);
    assert.deepEqual(report.prices[1].slice(0, 2), ["Cena za m² (zł/m²)", "1"]);
    assert.deepEqual(selectedOffers.priceBands.unit, [{ lower: 5000, upper: 5000, count: 1 }]);
    assert.doesNotMatch(text, /https?:/);
    assert.match(matchOffersReport({ ...context, demo: true }).reason, /wyszukaj Oferty/);

    saveSelectedOffersReport([]);
    assert.equal(matchOffersReport(context).selectedOffers, undefined);
    saveSelectedOffersReport([result.offers[0]]);
    saveOffersReport(undefined);
    saveSelectedOffersReport([result.offers[0]]);
    assert.match(matchOffersReport(context).reason, /wyszukaj Oferty/);
    saveOffersReport(summary);
    assert.equal(matchOffersReport(context).selectedOffers, undefined);
  } finally {
    saveOffersReport(undefined);
  }
});

test("przedziały cen liczą każdą poprawną stawkę, również na granicach", () => {
  const ranges = summarizeOffers({
    offers: [100, 110, 120, 130, 140, null].map(priceM2 => ({ priceM2 })),
    sources: [],
  }, query, offersPlace(location), { demo: true }).priceBands;
  assert.deepEqual(ranges.total, []);
  assert.deepEqual(ranges.unit, [
    { lower: 100, upper: 120, count: 2 },
    { lower: 120, upper: 140, count: 3 },
  ]);
  // Pojedyncze skrajne ceny nie rozciągają przedziałów reszty ofert.
  const wide = summarizeOffers({
    offers: [2000, ...Array.from({ length: 100 }, (_, i) => 9000 + i * 70), 30_000].map(priceM2 => ({ priceM2 })), sources: [],
  }, query, offersPlace(location), { demo: true }).priceBands.unit;
  assert.deepEqual([wide[0].lower, wide[1].upper - wide[1].lower, wide.at(-1).upper], [null, 1000, null]);
  assert.equal(wide.reduce((sum, { count }) => sum + count, 0), 102);
});
