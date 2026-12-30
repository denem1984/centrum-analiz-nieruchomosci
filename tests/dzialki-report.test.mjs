import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { collectReportParcel, parcelUnitReport, reportMapLayers, reportMapLegends } from "../app/js/modules/dzialki/report-data.js";
import { getDzialkiState, updateDzialkiState } from "../app/js/modules/dzialki/state.js";
import { completeReportParcels, mountParcelPdf, parcelMapProblem, parcelReportBusy, parcelReportSize, setParcelReportLocation } from "../app/js/modules/dzialki/report-ui.js";
import { createPropertyVerification } from "../app/js/location/property-verification.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { buildMapClickFeatureInfoUrl } from "../app/js/modules/dzialki/egib-layers.js";
import { buildParcelUrl } from "../app/js/modules/dzialki/search.js";
import { buildMpzpInfoUrl, buildDzinfoUrl } from "../app/js/modules/dzialki/planning-services.js";
import { createParcelPdf } from "../app/js/modules/dzialki/report-pdf.js";
import { createCombinedPdf } from "../app/js/modules/raport/pdf.js";

test("dane MPZP i komunikat o niedostępnym źródle są rozdzielone", async () => {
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
  const parcel = await collectReportParcel({ point, addressPoint: point, signal: new AbortController().signal, fetchImpl,
    readPog: async () => ({ adopted: { zones: [], plan: null }, pending: { zones: [], plan: null }, draft: { zones: [], plan: null }, draftZones: [], incomplete: false }) });
  assert.equal(parcel.id, id);
  assert.equal(parcel.matchesAddress, true);
  const fields = Object.fromEntries(parcel.fields);
  assert.equal(fields.Gmina, "Łąki Żółte");
  assert.equal(fields.Powierzchnia, "1\u00a0234 m² (0,1234 ha)");
  assert.equal(fields["Zagospodarowanie (MPZP)"], "Fikcyjny plan");
  assert.match(parcel.notices.join(" "), /Część informacji o planie miejscowym jest niedostępna/);
  assert.deepEqual(new Set(visited), new Set(responses.keys()));
  assert.equal(await collectReportParcel({ point, fetchImpl: async () => ({ ok: true, text: async () => "<FeatureInfoResponse/>" }) }), null);
  await assert.rejects(() => collectReportParcel({ point, fetchImpl: async () => ({ ok: true, text: async () => "<ServiceExceptionReport/>" }) }));
});

test("działka zaznaczona na mapie dostaje w raporcie nazwy powiatu, gminy i obrębu", async () => {
  const id = "998877_2.0001.12/3", none = { zones: [], plan: null };
  const geometry = { type: "Polygon", coordinates: [[[16, 53], [16.001, 53], [16.001, 53.001], [16, 53]]] };
  const read = async selection => {
    let asked = 0;
    const parcel = await collectReportParcel({ selection: { parcel: { id }, geometry, egib: { area: "0,1 ha" }, ...selection },
      signal: new AbortController().signal, readPog: async () => ({ adopted: none, pending: none, draft: none, draftZones: [], incomplete: false }),
      fetchImpl: async url => {
        if (url !== buildParcelUrl("998877_2.0001", "12/3")) return new Response(null, { status: 404 });
        asked += 1;
        return new Response("0\n" + id + "|998877_2|12/3|Powiat Łącki|Łąki Żółte|Śródmieście|POLYGON((16 53,17 53,17 54,16 53))");
      } });
    return { asked, names: parcel.fields.slice(1, 4).map(([, value]) => value) };
  };
  assert.deepEqual(await read({}), { asked: 1, names: ["Łącki", "Łąki Żółte", "Śródmieście"] });
  assert.deepEqual(await read({ countyName: "A", communeName: "B", region: { name: "C" } }), { asked: 0, names: ["A", "B", "C"] });
});

test("raport pisze o braku wskazań planu miejscowego tylko po komplecie odpowiedzi", async () => {
  const none = { zones: [], plan: null };
  const read = async ({ features = [], nationalDown = false } = {}) => {
    const parcel = await collectReportParcel({ selection: { parcel: { id: "998877_2.0001.12/3" }, egib: { area: "0,1 ha" } }, point: { lat: 53, lng: 17 },
      signal: new AbortController().signal, readPog: async () => ({ adopted: none, pending: none, draft: none, draftZones: [], incomplete: false }),
      fetchImpl: async url => {
        if (url.includes("KrajowaIntegracja")) return nationalDown ? new Response(null, { status: 503 }) : new Response("brak wyniku dla wskazanego obszaru");
        if (url.includes("/eziudp/")) return Response.json({ data: [] });
        if (url.includes("mpzp-gmina")) return Response.json({ exists: false, plans: [] });
        if (url.includes("/dzinfo")) return Response.json({ mpzp: null });
        if (url.includes("wms-mpzp")) return Response.json({ type: "FeatureCollection", features });
        return new Response(null, { status: 404 });
      } });
    return { text: Object.fromEntries(parcel.fields)["Zagospodarowanie (MPZP)"], notices: parcel.notices.join(" "), missing: parcel.missing };
  };
  const empty = await read();
  assert.equal(empty.text, "Sprawdzone źródła nie wskazały planu miejscowego w tym miejscu (odczyt w jednym punkcie działki)");
  assert.doesNotMatch(empty.notices, /miejscow/);
  assert.deepEqual(empty.missing, ["uldk"], "bez obrysu z ULDK opis obejmuje tylko jeden punkt");
  const draft = { properties: { Tytuł: "PLAN TESTOWY", Status: "W OPRACOWANIU", "Wersja obowiązuje od": "24.02.2026" } };
  assert.match((await read({ features: [draft] })).text, /^Sprawdzone źródła nie wskazały obowiązującego planu .*\nPROJEKT – nie obowiązuje: Plan Testowy · wersja danych od 24\.02\.2026$/);
  const down = await read({ nationalDown: true });
  assert.equal(down.text, "");
  assert.match(down.notices, /Część informacji o planie miejscowym jest niedostępna/);
  assert.deepEqual(down.missing, ["mpzp", "uldk"]);
  assert.equal((await read({ features: [draft], nationalDown: true })).text, "Nie udało się sprawdzić, czy na działce obowiązuje plan miejscowy\nPROJEKT – nie obowiązuje: Plan Testowy · wersja danych od 24.02.2026");
  const binding = { properties: { ...draft.properties, Status: "PRAWNIE WIĄŻĄCY LUB REALIZOWANY" } };
  assert.doesNotMatch((await read({ features: [binding], nationalDown: true })).text, /Nie udało się/);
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
  assert.equal(unit.energy[0], "Świadectwo energetyczne · brak danych");
  assert.match(unit.notices.join(" "), /świadectwo energetyczne dotyczy innego lokalu/);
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
  assert.deepEqual(reportMapLegends(enabled, "MN - test\nLinie zabudowy - test", ["mpzp"])[0].rows, [[null, "MN - test"], [null, "Linie zabudowy - test"]]);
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
  assert.deepEqual(reportMapLegends(state, "MN", []), []);
  assert.ok(!reportMapLayers(state).includes("Mapa własności"));
  const legends = reportMapLegends(state, "MN", ["ownership"]);
  assert.ok(reportMapLayers(state, { visiblePlanningLayers: ["ownership"] }).includes("Mapa własności"));
  assert.equal(legends.length, 1);
  assert.equal(legends[0].rows.length, 17);
  const view = { image, width: 900, height: 920, layers: ["OpenStreetMap", "Numery działek", "Mapa własności"],
    attributions: "Leaflet | OpenStreetMap | GUGiK / Geoportal", notices: ["Niepełny obraz: pominięte elementy mapy: 2."], legends };
  const paragraphs = [];
  function RecordingPdf(options) {
    const doc = new jsPDF(options);
    const text = doc.text;
    doc.text = (...args) => { paragraphs.push(String(args[0])); return text.apply(doc, args); };
    return doc;
  }
  const doc = createParcelPdf(RecordingPdf, font.toString("base64"), [{ id: "998877_2.0001.1", fields: [] }], [view]);
  assert.equal(doc.getNumberOfPages(), 2);
  assert.match(paragraphs.join(" "), /Mapa własności - grupy rejestrowe/);
  assert.doesNotMatch(paragraphs.join(" "), /Niepełny obraz|pominięte elementy/);
});

test("PDF ma cały rysunek planu pod działką, legendę raz i dwie mapy na stronie", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url));
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==";
  const [listed, other] = ["998877_2.0001.1", "998877_2.0001.2"].map(id => ({ id, image, source: "GUGiK / Geoportal" }));
  const view = { image, width: 776, height: 506, layers: ["OpenStreetMap", "MPZP"], attributions: "OpenStreetMap", notices: [],
    legends: [{ label: "Orientacyjne oznaczenia MPZP", rows: [[null, "MN - zabudowa jednorodzinna"]] }] };
  const draw = snapshots => {
    const pages = [], images = [];
    createParcelPdf(function (options) {
      const doc = new jsPDF(options), { text, addImage } = doc, page = () => doc.getCurrentPageInfo().pageNumber;
      doc.text = (...args) => { (pages[page()] ??= []).push(String(args[0])); return text.apply(doc, args); };
      doc.addImage = (...args) => { images.push([page(), args[3], args[3] + args[5], args[4]]); return addImage.apply(doc, args); };
      return doc;
    }, font.toString("base64"), [{ id: listed.id, fields: [["Gmina", "Testowa"]], planDrawing: listed }], snapshots);
    assert.ok(images.every(([, top, end]) => top >= 16 && end <= 278), "obrazy mieszczą się na stronie");
    return { pages: pages.slice(1).map(page => page.join("|")), images };
  };
  const { pages, images } = draw([{ ...view, planDrawing: listed }, view, view, view]);
  assert.match(pages[0], /Gmina: Testowa\|Rysunek planu miejscowego z obrysem działki 998877_2\.0001\.1 · GUGiK/);
  assert.equal(images[0][3], 160);
  assert.equal(pages.join().split("Orientacyjne oznaczenia MPZP").length, 2, "legenda jest raz");
  assert.equal(pages.join().split("Rysunek planu miejscowego").length, 2, "rysunek nie powtarza się przy mapie");
  assert.deepEqual(images.map(([page]) => page), [1, 2, 3, 3, 4]);
  assert.equal(images[4][3], 178, "ostatnia mapa bez pary ma pełną szerokość");
  assert.match(draw([{ ...view, planDrawing: other }]).pages.join("|"), /Rysunek planu miejscowego z obrysem działki 998877_2\.0001\.2/, "działka spoza listy");
  const notes = drawn => drawn.pages.join("|").split("puste trójkąty - nieprzekraczalna").length - 1;
  const plain = { ...view, legends: [] };
  assert.equal(notes({ pages }), 0, "oznaczenia MPZP pod mapą wystarczają");
  assert.equal(notes(draw([])), 1);
  assert.equal(notes(draw([{ ...plain, planDrawing: other }])), 1, "opis linii jest raz, także przy dwóch rysunkach");
  assert.match(draw([]).pages[0], /Rysunek planu miejscowego[^|]*\|Typowe oznaczenie linii zabudowy/);
});

test("opis jednej strefy nie dzieli się między strony w obu raportach", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = (await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url))).toString("base64");
  const zones = count => Array.from({ length: count }, (_, i) => "POCZĄTEK" + i + " strefa wielofunkcyjna z zabudową mieszkaniową wielorodzinną · ok. 10% działki · maks. wysokość zabudowy 18 m · maks. intensywność zabudowy 1,3 · maks. udział powierzchni zabudowy 40% · min. powierzchnia biologicznie czynna 30% KONIEC" + i).join("\n");
  const draw = (create, count, before) => {
    const pages = [];
    create(function (options) {
      const doc = new jsPDF(options), { text } = doc;
      doc.text = (...args) => { (pages[doc.getCurrentPageInfo().pageNumber] ??= []).push([String(args[0]), args[2]]); return text.apply(doc, args); };
      return doc;
    }, { id: "998877_2.0001.1", fields: [...Array.from({ length: before }, (_, i) => ["Pole " + i, "x"]), ["Plan ogólny", zones(count)]] });
    return pages.slice(1);
  };
  const single = (Pdf, parcel) => createParcelPdf(Pdf, font, [parcel], []);
  const location = { voivodeship: { name: "Testowe" }, powiat: { name: "testowy" }, gmina: { name: "Testowa", terc7: "9988772" } };
  const combined = (Pdf, parcel) => createCombinedPdf(Pdf, font, { location, sections: [{ id: "dzialki", appendix: { parcels: [parcel], snapshots: [] } }] });
  for (const [create, limit] of [[single, 278], [combined, 274.1]]) for (const count of [4, 30]) for (const before of [0, 7, 14, 21]) {
    const pages = draw(create, count, before), joined = pages.map(page => page.map(([line]) => line).join(" "));
    for (let i = 0; i < count; i++) {
      const start = joined.findIndex(page => page.includes("POCZĄTEK" + i + " "));
      assert.ok(start >= 0 && new RegExp("KONIEC" + i + "(?!\\d)").test(joined[start]), create.name + ", pól przed: " + before + ", strefa " + i);
    }
    const header = joined.map(page => page.includes("Działka 998877_2.0001.1 (cd.)"));
    const first = joined.findIndex(page => page.includes("998877_2.0001.1"));
    assert.deepEqual(header, joined.map((_, index) => index > first), "numer działki jest na każdej kolejnej stronie jej opisu");
    assert.ok(pages.flat().every(([, y]) => y <= limit || y === 287), "tekst mieści się na stronie");
  }
});

test("niedostępna warstwa wyświetla komunikat na mapie i szczegóły w liście przy eksporcie", async () => {
  const { document } = createFakeDom();
  const mapViewport = document.createElement("section");
  const mapNode = document.createElement("div");
  mapViewport.append(mapNode);
  document.body.append(mapViewport);
  const reason = "Próba testowa: brak kafelka.";
  const report = mountParcelPdf(document.body, {
    mapViewport, getMapNode: () => mapNode, getViewKey: () => "test",
    getLayerStates: () => [], verification: createPropertyVerification(),
    async capture() { return { notices: [reason], visiblePlanningLayers: [] }; },
  });
  try {
    const outcome = await report.addSnapshot();
    assert.equal(outcome.state, "warning");
    const notice = document.getElementById("dzialki-report-dismiss").parentElement;
    assert.equal(notice.dataset.state, "warning");
    assert.match(notice.textContent, /brak kafelka/);
    assert.equal(notice.parentElement, mapViewport);
    assert.match(document.getElementById("dzialki-pdf-snapshots").textContent, /Ograniczenia zapisu.*brak kafelka/);
    assert.equal(document.getElementById("dzialki-pdf-limits").hidden, false);
    document.getElementById("dzialki-pdf-clear").click();
    assert.equal(document.getElementById("dzialki-pdf-limits").hidden, true);
  } finally { report.cleanup(); }
});

test("widok mapy zapisuje się także wtedy, gdy mapa własności się nie wczytała", async t => {
  const { document } = createFakeDom();
  const drafts = [], before = getDzialkiState().thematicLayers;
  setParcelReportLocation("bez-mapy-wlasnosci");
  updateDzialkiState({ thematicLayers: { ...before, ownership: true } });
  let visiblePlanningLayers = [];
  const report = mountParcelPdf(document.body, {
    getMapNode: () => document.body, getViewKey: () => "test", verification: createPropertyVerification(), onDraft: draft => drafts.push(draft),
    getLayerStates: () => visiblePlanningLayers.length ? [] : [{ label: "Mapa własności", state: "incomplete", detail: "Niepełne wczytanie: 0/12" }],
    capture: async () => ({ notices: [], visiblePlanningLayers, ownership: { city: null, parcels: true } }),
  });
  t.after(() => { report.cleanup(); updateDzialkiState({ thematicLayers: before }); setParcelReportLocation("bez-mapy-wlasnosci-koniec"); });
  const outcome = await report.addSnapshot();
  assert.deepEqual([outcome.state, outcome.message], ["warning", "Dodano widok mapy. Mapa własności nie jest widoczna na zapisanym obrazie."]);
  assert.deepEqual([parcelReportSize().snapshots, parcelMapProblem()], [1, ""]);
  const [view] = drafts.at(-1).snapshots;
  assert.ok(!view.layers.includes("Mapa własności"));
  assert.ok(!view.legends.some(({ label }) => /własności/.test(label)), "raport nie ma legendy mapy, której nie widać");
  assert.equal(view.notices.length, 2);

  visiblePlanningLayers = ["ownership"];
  assert.equal((await report.addSnapshot()).message, "Dodano widok mapy do raportu.");
  assert.ok(drafts.at(-1).snapshots[1].layers.includes("Mapa własności"));
});

test("mapa w raporcie nie ma popupu działki z listy, także dodanej później", async t => {
  const { document } = createFakeDom();
  const id = "998877_2.0001.7", drafts = [], downloads = [];
  setParcelReportLocation("popup-mapy");
  const report = mountParcelPdf(document.body, {
    getMapNode: () => document.body, getViewKey: () => "test", getLayerStates: () => [], verification: createPropertyVerification(),
    readParcel: async () => ({ id, fields: [] }), onDraft: draft => drafts.push(draft),
    download: async (_parcels, views) => { downloads.push(views); },
    capture: async () => ({ image: "z popupem", plainImage: "bez popupu", popupParcelId: id, notices: [], visiblePlanningLayers: [] }),
  });
  t.after(() => { report.cleanup(); setParcelReportLocation("popup-mapy-koniec"); });
  const image = () => drafts.at(-1).snapshots[0].image;
  await report.addSnapshot();
  assert.equal(image(), "z popupem");
  await report.addParcel({ id });
  assert.equal(image(), "bez popupu");
  document.getElementById("dzialki-pdf-save").click();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(downloads[0][0].image, "bez popupu");
  document.getElementById("dzialki-pdf-remove-parcel-0").click();
  assert.equal(image(), "z popupem", "po usunięciu działki z listy dane z popupu wracają na mapę");
});

test("raport zbiorczy czeka na zapis widoku mapy i zna powód jego braku", async () => {
  const { document } = createFakeDom();
  let finish;
  const image = () => ({ notices: [], visiblePlanningLayers: [] });
  setParcelReportLocation("miejsce-1");
  const mount = () => mountParcelPdf(document.body, {
    getMapNode: () => document.body, getViewKey: () => "test", getLayerStates: () => [], verification: createPropertyVerification(),
    capture: (_node, signal) => new Promise((resolve, reject) => {
      finish = { resolve, reject };
      signal.addEventListener("abort", () => reject(signal.reason));
    }),
  });
  const captured = async () => { while (!finish) await new Promise(resolve => setTimeout(resolve, 20)); };
  let report = mount();
  assert.equal(report.task(), null);
  const saved = report.addSnapshot();
  assert.ok(report.task());
  assert.equal(parcelReportBusy(), true);
  await captured();
  finish.resolve(image());
  await saved;
  assert.deepEqual([parcelReportBusy(), report.task(), parcelReportSize().snapshots, parcelMapProblem()], [false, null, 1, ""]);

  finish = null;
  const failed = report.addSnapshot();
  await captured();
  finish.reject(new Error("Test"));
  await failed;
  assert.match(parcelMapProblem(), /Nie udało się zapisać widoku mapy/);
  assert.equal(parcelReportSize().snapshots, 1);

  // Zmiana lokalizacji przerywa zapis i czyści listę.
  finish = null;
  const stopped = report.addSnapshot();
  await captured();
  setParcelReportLocation("miejsce-2");
  await stopped;
  assert.deepEqual([parcelReportBusy(), parcelReportSize().snapshots, parcelMapProblem()], [false, 0, ""]);
  report.cleanup();
});

test("braki działek uzupełniają się przed utworzeniem PDF, także w raporcie zbiorczym", async t => {
  const { document } = createFakeDom();
  const id = "998877_2.0001.8", drafts = [], downloads = [], asked = [];
  const answers = [];
  const entry = (text, ...missing) => ({ id, missing, notices: missing.map(() => "Brak źródła."), fields: [["MPZP", text]] });
  setParcelReportLocation("braki");
  const mount = () => mountParcelPdf(document.body, {
    getMapNode: () => null, verification: createPropertyVerification(), onDraft: draft => drafts.push(draft),
    async readParcel(input) {
      asked.push(input);
      input.onEgib({ area: "0,1 ha" });
      const answer = answers.shift();
      if (!answer) throw new Error("Odmowa");
      return answer;
    },
    download: async list => { downloads.push(list.map(parcel => parcel.fields[0][1])); },
  });
  let report = mount();
  t.after(() => { report.cleanup(); setParcelReportLocation("braki-koniec"); });
  const save = async () => {
    const count = downloads.length;
    document.getElementById("dzialki-pdf-save").click();
    while (downloads.length === count) await new Promise(resolve => setTimeout(resolve, 2));
    await new Promise(resolve => setTimeout(resolve, 2));
  };
  const point = { lat: 53, lng: 17 };
  answers.push(entry("bez planu", "mpzp"), entry("plan", "pog"), entry("plan"));
  await report.addParcel({ point });
  await save();
  assert.deepEqual(downloads, [["bez planu"]], "odczyt, który gubi inne dane, nie zastępuje poprzedniego");
  assert.deepEqual(asked[1].point, point);
  assert.deepEqual(asked[1].selection, { parcel: { id }, egib: { area: "0,1 ha" } }, "znane dane ewidencyjne nie są pobierane drugi raz");
  await save();
  assert.deepEqual(downloads.at(-1), ["plan"]);
  assert.equal(document.getElementById("dzialki-pdf-limits").hidden, true);
  await save();
  assert.equal(asked.length, 3, "komplet danych nie jest czytany ponownie");
  assert.equal(completeReportParcels(), null);

  // Trwała odmowa: najwyżej trzy próby, aż do ponownego dodania działki.
  document.getElementById("dzialki-pdf-clear").click();
  answers.push(entry("bez planu", "mpzp"));
  await report.addParcel({ point });
  asked.length = 0;
  for (let i = 0; i < 5; i += 1) await save();
  assert.equal(asked.length, 3);
  answers.push(entry("bez planu", "mpzp"));
  await report.addParcel({ point });

  // Raport zbiorczy uzupełnia listę po wyjściu z Analizy działki.
  report.cleanup();
  answers.push(entry("plan"));
  const task = completeReportParcels();
  assert.equal(parcelReportBusy(), true);
  assert.equal(completeReportParcels(), null, "drugie uzupełnianie nie rusza równolegle");
  await task;
  assert.equal(parcelReportBusy(), false);
  assert.equal(drafts.at(-1).parcels[0].fields[0][1], "plan");

  // Zmiana lokalizacji w trakcie: spóźniony odczyt nie wraca na listę.
  document.body.replaceChildren();
  report = mount();
  answers.push(entry("bez planu", "mpzp"));
  document.getElementById("dzialki-pdf-clear").click();
  await report.addParcel({ point });
  answers.push(entry("plan"));
  const late = completeReportParcels();
  setParcelReportLocation("inne-miejsce");
  await late;
  assert.deepEqual([parcelReportSize().parcels, parcelReportBusy()], [0, false]);
});
