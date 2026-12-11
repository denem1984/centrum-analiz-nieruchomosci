import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { collectReportParcel, parcelUnitReport, reportMapLegends } from "../app/js/modules/dzialki/report-data.js";
import { getDzialkiState } from "../app/js/modules/dzialki/state.js";
import { mountParcelPdf } from "../app/js/modules/dzialki/report-ui.js";
import { createPropertyVerification } from "../app/js/location/property-verification.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { buildMapClickFeatureInfoUrl } from "../app/js/modules/dzialki/egib-layers.js";
import { buildParcelUrl } from "../app/js/modules/dzialki/search.js";
import { buildMpzpInfoUrl, buildDzinfoUrl } from "../app/js/modules/dzialki/planning-services.js";
import { createParcelPdf } from "../app/js/modules/dzialki/report-pdf.js";

test("raport mapowy korzysta ze sprawdzonych URL-i i jawnie oznacza niepełny MPZP", async () => {
  const point = { lat: 53.15, lng: 16.74 };
  const id = "998877_2.0001.12/3";
  const responses = new Map([
    [buildMapClickFeatureInfoUrl(point), { text: async () =>
      '<FeatureInfoResponse><Attribute Name="Identyfikator działki">' + id + '</Attribute><Attribute Name="Pole pow. w ewidencji gruntów">0,1234 ha</Attribute></FeatureInfoResponse>' }],
    [buildParcelUrl("998877_2.0001", "12/3"), { text: async () =>
      "0\n" + id + "|998877_2|12/3|Powiat Łącki|Łąki Żółte|Śródmieście|POLYGON((16 53,17 53,17 54,16 53))" }],
    [buildMpzpInfoUrl(point, "998877"), { json: async () => ({ plans: [{ tytul: "Fikcyjny plan" }] }) }],
    [buildDzinfoUrl(id), { ok: false, status: 503 }],
  ]);
  const visited = [];
  const fetchImpl = async (url, options) => {
    assert.equal(options.method, "GET");
    assert.ok(responses.has(url), url);
    visited.push(url);
    return { ok: true, ...responses.get(url) };
  };
  const parcel = await collectReportParcel({ point, addressPoint: point, signal: new AbortController().signal, fetchImpl });
  assert.equal(parcel.id, id);
  assert.equal(parcel.matchesAddress, true);
  const fields = Object.fromEntries(parcel.fields);
  assert.equal(fields.Gmina, "Łąki Żółte");
  assert.equal(fields.Powierzchnia, "0,1234 ha");
  assert.match(fields["Zagospodarowanie (MPZP)"], /Fikcyjny plan\nWynik niepełny/);
  assert.deepEqual(new Set(visited), new Set(responses.keys()));
  assert.equal(await collectReportParcel({ point, fetchImpl: async () => ({ ok: true, text: async () => "<FeatureInfoResponse/>" }) }), null);
  await assert.rejects(() => collectReportParcel({ point, fetchImpl: async () => ({ ok: true, text: async () => "<ServiceExceptionReport/>" }) }));
});

const startAddress = {
  version: "2", kind: "adres", source: "start", match: "exact",
  voivodeship: { code: "28", name: "Warmińsko-mazurskie" },
  powiat: { code: "2862", name: "Olsztyn" },
  gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 },
  place: { simc7: "0000011", name: "Miejscowość testowa" },
  street: { simc7: "0000011", ulic5: "00002", name: "ul. Świerkowa", number: "1A" },
  point: { lat: 53.15, lon: 16.74, role: "address", crs: "EPSG:4326" },
};

test("PDF pobiera dane lokalu tylko przy aktywnej zgodzie dla bieżącego adresu i listy działek", async () => {
  const { document } = createFakeDom();
  const verification = createPropertyVerification();
  verification.useLocation(startAddress, true);
  verification.setUnitNumber("12B");
  verification.saveEnergy({
    scope: "unit", number: "SCHE/TEST/1", address: "Miejscowość testowa, ul. Świerkowa 1A",
    unitNumber: "12b", issued: "2025-03-04", validUntil: "2035-03-04", eu: "20,5",
  });
  const exports = [];
  const pdf = mountParcelPdf(document.body, {
    getMapNode: () => null,
    verification,
    async readParcel({ id, addressPoint }) {
      assert.deepEqual(addressPoint, { lat: 53.15, lng: 16.74 });
      return { id, fields: [], matchesAddress: id === "testowy-1" };
    },
    async download(_parcels, _snapshots, _signal, unit) { exports.push(unit); },
  });
  const checkbox = document.getElementById("dzialki-pdf-include-unit");
  const save = document.getElementById("dzialki-pdf-save");
  assert.equal(checkbox.disabled, true);
  await pdf.addParcel({ id: "testowy-1" });
  assert.equal(checkbox.checked, true);
  save.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(exports[0].address, /Świerkowa 1A · lokal 12B/);
  assert.deepEqual(exports[0].climate.slice(1, 3), ["Powodzie · 1/5", "Podtopienia · 2/5"]);
  assert.match(exports[0].energy.join(" "), /SCHE\/TEST\/1.*EU 20,5 kWh/);
  assert.doesNotMatch(exports[0].climate.join(" "), /spełnia|nie spełnia/i);
  checkbox.checked = false;
  checkbox.dispatch("change");
  save.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(exports[1], null);
  assert.equal(checkbox.checked, false);
  await pdf.addParcel({ id: "testowy-2" });
  assert.equal(checkbox.checked, false);
  checkbox.checked = true;
  checkbox.dispatch("change");
  verification.useLocation({ ...startAddress, street: { ...startAddress.street, number: "2" } }, true);
  assert.equal(checkbox.checked, false);
  assert.doesNotMatch(document.getElementById("dzialki-pdf-unit-address").textContent, /12B/);
  document.getElementById("dzialki-pdf-clear").click();
  pdf.cleanup();
});

test("blok lokalu oddzielnie oznacza braki Klimady i pomija świadectwo innego lokalu", () => {
  const unit = parcelUnitReport(startAddress, {
    unitNumber: "12B", energy: { scope: "unit", unitNumber: "A1" },
  });
  assert.match(unit.address, /lokal 12B$/);
  assert.match(unit.climate[1], /^Powodzie · Brak danych/);
  assert.match(unit.climate[2], /^Podtopienia · Brak danych/);
  assert.match(unit.energy[0], /innego numeru lokalu/);
  assert.equal(parcelUnitReport({ ...startAddress, kind: "miejscowosc" }, {}), null);
  assert.equal(parcelUnitReport({ ...startAddress, street: { name: "Świerkowa" } }, {}), null);
});

test("lokalna czcionka i biblioteka PDF zachowują zgodność z przypiętymi zasobami", async () => {
  for (const [name, hash] of [
    ["jspdf.umd.min.js", "e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54"],
    ["NotoSans-Regular.ttf", "f5f552c8c5edb61fe6efb824baf4d4de47b1a8689ab4925ff43f7bd6a4ebece5"],
  ]) {
    const bytes = await readFile(new URL("../app/vendor/dzialki/pdf/" + name, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash);
  }
});

test("raport odróżnia legendy MPZP od POG dla każdego zapisanego widoku", () => {
  const state = getDzialkiState();
  assert.deepEqual(reportMapLegends(state, "MN - test"), []);
  for (const key of ["pogAdopted", "pogPending", "pogDraftRu", "pogDraftGugik"]) {
    const pog = { ...state, planningLayers: { [key]: true } };
    const legends = reportMapLegends(pog, "MN - test", [key]);
    assert.equal(legends.length, 1);
    assert.match(legends[0].label, /POG/);
    assert.match(legends[0].rows[2][1], /^SJ - strefa/);
    assert.equal(legends[0].rows.length, 14);
  }
  const enabled = { ...state, planningLayers: { mpzp: true, pogAdopted: true, pogDraftGugik: true } };
  assert.deepEqual(reportMapLegends(enabled, "MN - test", []), []);
  const onlyPog = reportMapLegends(enabled, "MN", ["pogAdopted"]);
  assert.equal(onlyPog.length, 1);
  assert.match(onlyPog[0].rows[0][1], /obowiązujący/);
  assert.doesNotMatch(onlyPog[0].rows[0][1], /projektowany/);
  assert.deepEqual(reportMapLegends(enabled, "MN", ["mpzp", "pogAdopted", "pogDraftGugik"])
    .map(legend => legend.label), ["Orientacyjne oznaczenia MPZP", "Oznaczenia stref planu ogólnego (POG)"]);
});

test("widok własności i wszystkie 17 grup mieszczą się na jednej stronie PDF", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==";
  const state = { ...getDzialkiState(), thematicLayers: { ownership: true }, planningLayers: { mpzp: true } };
  const legends = reportMapLegends(state, "MN", []);
  assert.equal(legends.length, 1);
  assert.equal(legends[0].rows.length, 17);
  const view = { image, width: 900, height: 920, layers: ["OpenStreetMap", "Numery działek", "Mapa własności"],
    attributions: "Leaflet | OpenStreetMap | GUGiK / Geoportal", notices: ["Niepełny obraz: pominięte elementy mapy: 2."], legends };
  const doc = createParcelPdf(jsPDF, font.toString("base64"), [{ id: "998877_2.0001.1", fields: [] }], [view]);
  assert.equal(doc.getNumberOfPages(), 2);
});
