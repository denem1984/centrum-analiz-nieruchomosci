import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { BACKENDS } from "../app/js/config.js";
import { summarizeOffers } from "../app/js/location/market-report.js";
import { createOffersClient, searchValues } from "../app/js/modules/oferty/client.js";
import { createOffersDemoFetch, demoPlaces } from "../app/js/modules/oferty/demo.js";
import { offersWorkbook } from "../app/js/modules/oferty/export.js";
import { comparison, normalizeResults, sortOffers } from "../app/js/modules/oferty/results.js";

const fields = { location: "Nowa Wieś", radius: "5", propertyType: "działka", mode: "range", min: "80", max: "120" };
const place = { name: "Nowa Wieś", teryt: "020101", simc: "0123020" };

test("arkusz ofert zachowuje zakres i kodowanie dokładnych tras wrappera", async () => {
  const requests = [];
  const client = createOffersClient({ fetchImpl: async (url, options) => {
    requests.push(url);
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "omit");
    const path = new URL(url).pathname;
    assert.ok(path.endsWith("combined"));
    return Response.json({ offers: [] });
  } });
  await client.search(searchValues(fields), place);
  const origin = BACKENDS.Oferty.baseUrl;
  await client.search(searchValues(fields), { ...place, powiat: "wrocławski", gmina: "Długołęka" });
  assert.deepEqual(requests, [
    origin + "/api/live/combined?location=Nowa%20Wie%C5%9B&teryt=020101&simc=0123020&area=100&tolerance=20&radius=5&propertyType=dzia%C5%82ka",
    origin + "/api/live/combined?location=Nowa%20Wie%C5%9B&teryt=020101&simc=0123020&area=100&tolerance=20&radius=5&propertyType=dzia%C5%82ka&powiat=wroc%C5%82awski&gmina=D%C5%82ugo%C5%82%C4%99ka",
  ]);
});

test("zachowuje kontrakt trybu bez filtra, tolerancji i dokładnego zakresu", () => {
  const open = searchValues({ ...fields, mode: "none" });
  assert.deepEqual([open.area * (1 - open.tolerance / 100), open.area * (1 + open.tolerance / 100)], [0, 2_000_000]);
  assert.equal(searchValues({ ...fields, mode: "percent", area: "83.5", tolerance: "10" }).area, 83.5);
  assert.equal(searchValues({ ...fields, min: "82.5", max: "82.5" }).tolerance, 0);
  assert.throws(() => searchValues({ ...fields, min: "150" }), /Od/);
  assert.throws(() => searchValues({ ...fields, min: "" }), /Od/);
});

test("rozpoznaje błędne odpowiedzi", async () => {
  const client = createOffersClient({ fetchImpl: async () => Response.json(place) });
  await assert.rejects(client.search(searchValues(fields), place), /listy ofert/);
  const broken = createOffersClient({ fetchImpl: async () => new Response("HTML", { status: 502 }) });
  await assert.rejects(broken.search(searchValues(fields), place), /nieczytelną/);
  const offline = createOffersClient({ fetchImpl: async () => { throw new TypeError("Failed to fetch"); } });
  await assert.rejects(offline.search(searchValues(fields), place), /połączyć z usługą Oferty/);
});

test("wyjaśnia rozbieżności liczników, oznacza awarię portalu i sortuje braki na końcu", () => {
  const result = normalizeResults({
    beforeCrossDedup: 7, duplicatesRemoved: 2, unique: 5,
    sources: [{ portal: "Przykład", fetched: false, httpStatus: 503 }],
    offers: [{ price: null, priceM2: 0, url: "javascript:void(0)" }, { price: "200", url: "https://example.com/1" }, { price: 100 }],
  }, searchValues(fields), place);
  assert.deepEqual([result.filtered, result.duplicates, result.accepted], [7, 2, 3]);
  assert.match(result.countWarnings[0], /bez dopasowanego statusu portalu: 3/);
  assert.match(result.countWarnings[1], /zgłoszona przez usługę różni się/);
  assert.equal(result.sources[0].failed, true);
  assert.equal(result.offers[0].url, "");
  assert.deepEqual(sortOffers(result.offers, "price", -1).map((offer) => offer.price), [200, 100, null]);
  assert.deepEqual(sortOffers(result.offers, "price", 1).map((offer) => offer.price), [100, 200, null]);
});

for (const propertyType of ["mieszkanie", "dom", "działka", "Lokal użytkowy", "Nieruchomość komercyjna"]) {
  test("liczy dwa rodzaje duplikatów i przyjęte wiersze · " + propertyType, () => {
    const data = {
      beforeCrossDedup: 6, duplicatesRemoved: 3, unique: 3,
      sources: [
        { portal: "Morizon", filtered: 4, crossPortalDuplicatesRemoved: 2, internalDuplicatesRemoved: 2 },
        { portal: "Gratka", filtered: 2, uniqueAfterCrossPortal: 2, acceptedAfterDedup: 2 },
      ],
      offers: [{ source: "morizon" }, { portal: " Morizon " }, { source: "Gratka" }],
    };
    const result = normalizeResults(data, searchValues({ ...fields, propertyType }), place);
    const counts = ({ filtered, duplicates, accepted }) => [filtered, duplicates, accepted];
    assert.deepEqual(result.sources.map(counts), [[6, 4, 2], [2, 1, 1]]);
    assert.deepEqual(counts(result), [8, 5, 3]);
    assert.equal(result.sources.reduce((sum, source) => sum + source.accepted, 0), result.offers.length);
    assert.deepEqual(result.countWarnings, []);
  });
}

test("starsza odpowiedź mieszkaniowa liczy alias duplikatów tylko raz", () => {
  const data = {
    version: "0.9.0-portal-location-resolution",
    beforeCrossDedup: 3, duplicatesRemoved: 2, unique: 1,
    sources: [{ portal: "Gratka", filtered: 3, crossPortalDuplicatesRemoved: 2, internalDuplicatesRemoved: 2 }],
    offers: [{ source: "Gratka" }],
  };
  const result = normalizeResults(data, searchValues(fields), place);
  assert.deepEqual([result.filtered, result.duplicates, result.accepted], [3, 2, 1]);
  assert.equal(result.sources[0].duplicates, 2);

  data.sources[0].internalDuplicateReasons = { "powtórzone ogłoszenie": 2 };
  const independent = normalizeResults(data, searchValues(fields), place);
  assert.deepEqual([independent.filtered, independent.duplicates, independent.accepted], [5, 4, 1]);
  assert.equal(independent.sources[0].duplicates, 4);
});

test("karty portali nie liczą podwójnie powtórzonego statusu i sygnalizują brakujący status", () => {
  const result = normalizeResults({
    offers: [{ source: "Nieruchomości-online" }, { source: "Gratka" }],
    sources: [{ portal: "nieruchomości-online", filtered: 2 }, { portal: " Nieruchomości-online ", filtered: 2 }],
  }, searchValues(fields), place);
  assert.deepEqual(result.sources.map((source) => source.accepted), [1]);
  assert.equal(result.accepted, 2);
  assert.match(result.countWarnings[0], /statusu portalu: 1/);
});

const scopedPlace = { name: "Ruciane-Nida", teryt: "2816044", simc: "0977841", powiat: "piski" };
const portalLinks = [
  ["Adresowo", (kind, city) => `https://adresowo.pl/o/${kind}-${city}-ul-testowa-ab1234`],
  ["Morizon", (kind, city) => `https://www.morizon.pl/oferta/sprzedaz-${kind}-piski-${city}-80m2-mzn12345`],
  ["Domiporta", (kind, city) => `https://www.domiporta.pl/nieruchomosci/sprzedam-${kind}-${city}-80m2/12345`],
  ["Gratka", (kind, city) => `https://gratka.pl/nieruchomosci/${kind}-${city}/ob/12345`],
  ["Nieruchomości-online", (kind, city) => `https://${city}.nieruchomosci-online.pl/${kind},na-sprzedaz/12345.html`],
];

for (const [propertyType, slug] of [["mieszkanie", "mieszkanie"], ["dom", "dom"], ["działka", "dzialka"],
  ["Lokal użytkowy", "biuro"], ["Nieruchomość komercyjna", "lokal-uzytkowy"]]) {
  test("promień 0 km pomija obce oferty z każdego źródła · " + propertyType, () => {
    const offers = portalLinks.flatMap(([source, link]) => [
      { source, locality: scopedPlace.name, url: link(slug, "ruciane-nida"), price: 250000, priceM2: 5000 },
      { source, locality: "Łódź", url: link(slug, "lodz"), price: 500000, priceM2: 10000 },
    ]);
    const result = normalizeResults({
      offers, unique: 10, sources: portalLinks.map(([portal]) => ({ portal, filtered: 2 })),
    }, { radius: 0, propertyType }, scopedPlace);
    assert.equal(result.accepted, 5);
    const report = summarizeOffers(result, { radius: 0, propertyType }, scopedPlace, { demo: false });
    assert.equal(report.count, 5);
    assert.equal(report.unitPrices.mean, 5000);
    assert.deepEqual(result.locationSkipped, { outside: 5, unverified: 0 });
    assert.deepEqual(result.countWarnings, []);
    assert.ok(result.sources.every(source => source.accepted === 1 && source.duplicates === 0 && source.locationSkipped === 1));
  });
}

test("kopiowana etykieta w ofercie komercyjnej wymaga zgodności ścieżki lub subdomeny", () => {
  const offers = portalLinks.map(([source, link]) => ({
    source, locality: scopedPlace.name, url: link("lokal-uzytkowy", "lodz"),
  }));
  offers.push(
    { source: "Adresowo", locality: scopedPlace.name, url: "https://adresowo.pl/o/lokal-lodz-przy-drodze-do-ruciane-nida-ab1234" },
    { source: "Adresowo", locality: scopedPlace.name, url: "https://adresowo.pl/o/ab1234" },
    { source: "Adresowo", locality: scopedPlace.name, url: "https://adresowo.pl/o/hotel-pensjonat-ruciane-nida-testowa-ab1234" },
  );
  const result = normalizeResults({ offers }, { radius: 0, propertyType: "Nieruchomość komercyjna" }, scopedPlace);
  assert.equal(result.accepted, 1);
  assert.match(result.offers[0].url, /hotel-pensjonat-ruciane-nida/);
  assert.equal(result.locationSkipped.outside + result.locationSkipped.unverified, 7);
});

test("zapis dzielnicy nie usuwa oferty, jeżeli ścieżka potwierdza miasto", () => {
  const query = { radius: 0, propertyType: "dom" };
  const result = normalizeResults({ offers: [
    { source: "Adresowo", locality: "Olsztyn Likusy", url: "https://adresowo.pl/o/dom-olsztyn-testowa-ab1234" },
    { source: "Adresowo", locality: "Olsztynek", url: "https://adresowo.pl/o/dom-olsztynek-testowa-ab1234" },
  ] }, query, { name: "Olsztyn" });
  assert.equal(result.accepted, 1);
  assert.equal(result.locationSkipped.outside, 1);
});

test("odpowiedź wskazująca inne SIMC nie trafia do raportu ani tabeli", () => {
  const query = { radius: 0, propertyType: "mieszkanie" };
  const result = normalizeResults({
    location: scopedPlace.name, resolvedLocation: { name: scopedPlace.name, simc: "0754321" },
    offers: [{ locality: scopedPlace.name }],
  }, query, scopedPlace);
  assert.equal(result.wrongSearchScope, true);
  assert.equal(result.accepted, 0);
});

test("źródło bez promienia jest ograniczone do miasta przy szerszym wyszukiwaniu", () => {
  const query = { radius: 10, propertyType: "działka" };
  const result = normalizeResults({
    sources: [{ portal: "Adresowo", appliedRadius: 0 }, { portal: "Morizon", appliedRadius: 10 }],
    offers: [{ source: "Adresowo", locality: "Łódź", url: "https://adresowo.pl/o/dzialka-lodz-ab1234" },
             { source: "Morizon", locality: "Sąsiednia Wieś", url: "https://www.morizon.pl/oferta/sprzedaz-dzialka-sasiednia-wies-100m2-mzn12345" }],
  }, query, scopedPlace);
  assert.equal(result.accepted, 1);
  assert.equal(result.offers[0].source, "Morizon");
});

test("odległość podana przez usługę rozstrzyga o promieniu", () => {
  const offer = (city, distanceKm) => ({ source: "Nieruchomości-online", locality: city, locationVerified: true, distanceKm,
    url: `https://${city.toLowerCase()}.nieruchomosci-online.pl/dom,na-sprzedaz/12345.html` });
  const result = normalizeResults({ sources: [{ portal: "Nieruchomości-online", appliedRadius: 10, radiusSupported: true }],
    offers: [offer("Bliska", 9.4), offer("Daleka", 12.1)] }, { radius: 10, propertyType: "dom" }, scopedPlace);
  assert.deepEqual(result.offers.map(({ url }) => new URL(url).hostname.split(".")[0]), ["bliska"]);
  assert.equal(result.locationSkipped.outside, 1);
});

test("kalkulator uwzględnia tylko dodatnie stawki, zachowuje znak odchylenia", () => {
  const result = comparison([{ priceM2: 6000 }, { priceM2: 8000 }, { priceM2: 0 }], 630000, 100);
  assert.deepEqual({ ...result, difference: Math.round(result.difference) }, { mean: 7000, count: 2, rate: 6300, difference: -10 });
  assert.equal(comparison([{ priceM2: null }], 500000, 50).difference, null);
});

test("zapis i ponowny odczyt XLSX zachowuje polski adres, liczby i tekstowe pola", () => {
  const require = createRequire(import.meta.url);
  const xlsx = require("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
  assert.equal(xlsx.version, "0.20.3");
  const offers = [{ type: "Działka", location: "Zażółć, Łąkowa 2", source: "=test", url: "https://example.com/a", price: 230000, area: 550.25, priceM2: null }];
  const buffer = xlsx.write(offersWorkbook(xlsx, offers), { type: "buffer", bookType: "xlsx" });
  const actual = xlsx.read(buffer, { type: "buffer" }).Sheets["Wybrane oferty"];
  assert.equal(actual.C2.v, offers[0].location);
  assert.equal(actual.D2.t, "s");
  assert.equal(actual.D2.f, undefined);
  assert.equal(actual.F2.v, 230000);
  assert.equal(actual.G2.v, 550.25);
  assert.equal(actual.H2, undefined);
});

test("fikstury Ofert rozróżniają miejscowości o tej samej nazwie", async () => {
  const client = createOffersClient({ fetchImpl: createOffersDemoFetch() });
  const items = await demoPlaces.search("Testowo");
  assert.equal(items.length, 2);
  assert.notEqual(items[0].simc, items[1].simc);
  assert.equal((await client.search(searchValues(fields), items[1])).location, "Testowo");
});

for (const propertyType of ["Lokal użytkowy", "Nieruchomość komercyjna"]) test("przyjmuje odległość sprawdzoną według miejscowości na karcie · " + propertyType, () => {
  const ad = { source: "Adresowo", locationVerified: true, price: 600000, area: 150, priceM2: 4000 };
  const query = { radius: 30, propertyType };
  const data = {
    location: scopedPlace.name, resolvedLocation: scopedPlace,
    sources: [{ portal: "Adresowo", locationMethod: "listing-location", radiusCoverage: "partial",
      appliedRadius: 30, filtered: 5, unknownLocation: 2, outsideLocation: 1 }],
    beforeCrossDedup: 5, duplicatesRemoved: 0, unique: 5,
    offers: [
      { ...ad, url: "https://adresowo.pl/o/abc001", locality: scopedPlace.name, distanceKm: 0 },
      { ...ad, url: "https://adresowo.pl/o/abc002", locality: "Sąsiednia Wieś", distanceKm: 18.5 },
      { ...ad, url: "https://adresowo.pl/o/abc003", locality: "Łódź", distanceKm: 200 },
      { ...ad, url: "https://adresowo.pl/o/abc004", locality: "Olsztyn", distanceKm: null },
      { ...ad, url: "https://adresowo.pl/nieruchomosci-komercyjne/", locality: scopedPlace.name, distanceKm: 0 },
    ],
  };
  const result = normalizeResults(data, query, scopedPlace);
  assert.equal(result.accepted, 2);
  assert.equal(result.filtered, 8);
  assert.deepEqual(result.locationSkipped, { outside: 2, unverified: 4 });
  assert.equal(result.sources[0].radiusCoverage, "partial");
  assert.equal(result.sources[0].locationSkipped, 6);
  assert.equal(result.sources[0].duplicates, 0);
  assert.equal(summarizeOffers(result, query, scopedPlace, { demo: false }).count, 2);
  assert.equal(normalizeResults({ ...data, location: "Pisz" }, query, scopedPlace).accepted, 0);
});
