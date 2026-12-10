import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { prepareRcnRecords, reviewRcnRows } from "../app/js/modules/rcn/records.js";
import { selectRcnRates, wordExportRecords } from "../app/js/modules/rcn/rates.js";
import { rcnWorkbook, rcnWorkbookBlob } from "../app/js/modules/rcn/report-xlsx.js";
import { fixtureExpected, offersExportFixture, rcnExportRecords, selectedOfferIds } from "./rcn-realistic-fixture.mjs";

const xlsx = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
const source = rcnExportRecords();
const rows = reviewRcnRows(prepareRcnRecords(source, "lokale"), "lokale");
const labels = ["Potwierdzona", "Niepotwierdzona", "Wykluczona"];
const byId = new Map(source.map(row => [row.transaction_id, row]));

for (const includeTentative of [false, true]) {
  const expected = includeTentative ? fixtureExpected.expanded : fixtureExpected.base;
  test("realistyczny eksport RCN rozlicza próbę " + expected.count, async () => {
    const analysis = selectRcnRates(rows, includeTentative);
    assert.deepEqual(Object.values(analysis.counts), fixtureExpected.classes);
    const word = wordExportRecords(analysis, false);
    assert.equal(word.length, expected.count);
    assert.ok(word.every(row => row.area * row.price_m2 === row.price));
    assert.ok(word.every(row => row.price_m2 === byId.get(row.transaction_id).price_m2));

    const blob = rcnWorkbookBlob(xlsx, rcnWorkbook(xlsx, analysis, []));
    const data = await blob.arrayBuffer();
    const book = xlsx.read(data, { type: "array", cellNF: true });
    const [stats, audit, active] = ["Statystyki", "AUDYT_RCN", "Transakcje"].map(name =>
      xlsx.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: null }).slice(1));
    const facts = new Map(stats);
    assert.equal(facts.get("Mediana transakcyjna"), expected.median);
    assert.equal(facts.get("Średnia transakcyjna"), expected.mean);
    assert.equal(facts.has("Ostrzeżenie"), expected.count === 8);
    assert.deepEqual(labels.map(label => audit.filter(row => row[7] === label).length), fixtureExpected.classes);
    assert.ok(audit.filter(row => row[7] === "Wykluczona").every(row => row[6] === null));
    assert.deepEqual(active.map(row => row[14]), word.map(row => row.transaction_id));
    assert.equal(book.Sheets.Transakcje.G2.z, "#,##0.00");
    const xml = new TextDecoder().decode(xlsx.CFB.find(xlsx.CFB.read(new Uint8Array(data), { type: "array" }),
      "/xl/worksheets/sheet1.xml").content);
    assert.match(xml, /ySplit="1"[^>]+state="frozen"/);
  });
}

test("oczekiwane statystyki Ofert zgadzają się dla wszystkich i zaznaczonych", () => {
  const { offers, sources } = offersExportFixture();
  assert.equal(sources.length, 5);
  for (const [subset, expected] of [[offers, fixtureExpected.allOffers],
    [selectedOfferIds.map(id => offers[id]), fixtureExpected.selectedOffers]]) {
    const rates = subset.map(row => row.price / row.area).sort((a, b) => a - b);
    assert.equal(rates.length, expected.count);
    assert.equal(rates.reduce((a, b) => a + b, 0) / rates.length, expected.mean);
    assert.equal((rates[rates.length / 2 - 1] + rates[rates.length / 2]) / 2, expected.median);
    const totals = subset.map(row => row.price).sort((a, b) => a - b);
    assert.equal(totals.reduce((a, b) => a + b, 0) / totals.length, expected.totalMean);
    assert.equal((totals[totals.length / 2 - 1] + totals[totals.length / 2]) / 2, expected.totalMedian);
  }
});
