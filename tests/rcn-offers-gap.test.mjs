import assert from "node:assert/strict";
import test from "node:test";
import { fetchOffers, gapFact, gapSentence, offersGap, offersTarget } from "../app/js/modules/rcn/offers-gap.js";
import { reportTextEditor } from "../app/js/modules/rcn/report-word-text.js";

const plain = text => text.replace(/[\u00a0\u202f]/g, " ");
const location = { voivodeship: { name: "przykładowe" }, powiat: { name: "przykładowy" }, gmina: { terc7: "9999991", name: "Alfa" } };
const village = { ...location, gmina: { terc7: "9999992", name: "Beta" }, place: { simc7: "9999901", name: "Gamma" } };
const flats = { layer: "lokale", function: "mieszkalna", area_mode: "none" };
const city = { ...flats, area_admin_level: "gmina", gmina_teryt6: "999999" };

test("oferty dobieramy tylko do całej miejscowości i zgodnego rodzaju", () => {
  assert.deepEqual(offersTarget(location, city, ""), { propertyType: "mieszkanie",
    place: { name: "Alfa", teryt: "9999991", gmina: "Alfa", powiat: "przykładowy", wojewodztwo: "przykładowe", simc: "" } });
  assert.equal(offersTarget({ ...location, place: { simc7: "9999902", name: "Alfa" } }, city, "").place.simc, "9999902");
  const inVillage = { ...flats, city: "gamma", teryt: "999999" };
  assert.equal(offersTarget(village, inVillage, "").place.simc, "9999901");
  assert.equal(offersTarget(village, inVillage, "").place.gmina, "Beta");
  // Gmina z wieloma miejscowościami, ulica, promień, rynek i przeznaczenie nie mają odpowiednika w ofertach.
  assert.equal(offersTarget(village, city, ""), null);
  for (const more of [{ street: "Długa" }, { area_mode: "radius" }, { area_mode: "polygon" }, { market: "pierwotny" }, { function: "handlowa" }, { teryt: "111111" }]) {
    assert.equal(offersTarget(village, { ...inVillage, ...more }, ""), null);
  }
  const house = { ...inVillage, layer: "dzialki", land_record_mode: "built_land", building_type: "only:mieszkalny" };
  assert.deepEqual(["none", "usable", "converted", "footprint"].map(unit => offersTarget(village, house, unit)?.propertyType), ["dom", "dom", "dom", undefined]);
  assert.equal(offersTarget(undefined, flats, ""), null);
});

test("pobranie obejmuje wszystkie powierzchnie i odrzuca oferty z innej miejscowości", async () => {
  let asked;
  const client = { search: async (query, place) => {
    asked = [query, place];
    return { offers: [{ locality: "Gamma", price: 500, area: 50, priceM2: 10 }, { locality: "Delta", price: 500, area: 50, priceM2: 10 }], sources: [] };
  } };
  const target = offersTarget(village, { ...flats, city: "Gamma", teryt: "999999" }, "");
  assert.equal((await fetchOffers(client, target)).length, 1);
  assert.deepEqual([asked[0].area, asked[0].tolerance, asked[0].radius, asked[1].simc], [100_000, 100, 0, "9999901"]);
});

test("różnica porównuje mediany w tym samym zakresie powierzchni", () => {
  const offers = [[45, 5500], [50, 5600], [55, 5800], [300, 100], [60, null]].map(([area, priceM2]) => ({ area, priceM2, price: 100_000 + area }));
  const analysis = { unit: "", active: { median: 5000 }, records: [{ area: 40 }, { area: 60 }] }, area = row => row.area;
  const gap = offersGap(offers, analysis, area);
  assert.deepEqual([gap.count, gap.median, Math.round(gap.difference * 100)], [3, 5600, 12]);
  assert.equal(plain(gapFact(gap)), "+12% · mediana ofert 5 600 zł/m² (3 oferty), mediana transakcji 5 000 zł/m²");
  assert.equal(plain(gapSentence(gap)), " Mediana cen ofertowych w tej miejscowości wynosi 5 600 zł/m² (3 oferty) i jest o 12% wyższa od mediany cen transakcji (5 000 zł/m²).");
  assert.match(gapSentence({ ...gap, difference: -0.04 }), /o 4% niższa od mediany cen/);
  assert.match(gapSentence({ ...gap, difference: 0.001 }), /i jest równa medianie cen/);
  assert.equal(offersGap(offers.slice(0, 2), analysis, area), null);
  assert.equal(offersGap(offers, { ...analysis, active: { median: null } }, area), null);
  // Same ceny transakcji porównujemy z cenami całych domów.
  assert.deepEqual([offersGap(offers, { ...analysis, unit: "none", active: { median: 100_000 } }, area)].map(({ count, median }) => [count, median]), [[5, 100_055]]);
  const edit = reportTextEditor({ kind: "flats", count: 5, offers: gap });
  assert.match(edit("Analizę nieruchomości oparto na 5 transakcjach."), /transakcjach\. Mediana cen ofertowych/);
});
