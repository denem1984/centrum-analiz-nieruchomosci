import test from "node:test";
import assert from "node:assert/strict";
import { NO_ZONE_NOTICE, planSymbolText, setPlanDrawing, setPlanSymbol, subscribePlanSymbols, withPlanSymbol } from "../app/js/modules/dzialki/mpzp-symbol.js";
import { drawnInFrame, mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { mountParcelPdf, setParcelReportLocation } from "../app/js/modules/dzialki/report-ui.js";
import { createPropertyVerification } from "../app/js/location/property-verification.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const ID = "998877_2.0001.12/3";
const geometry = { type: "Polygon", coordinates: [[[17, 53], [17.001, 53], [17.001, 53.001], [17, 53.001], [17, 53]]] };
const failing = { fetchImpl: async () => new Response(null, { status: 503 }) };
const show = data => {
  const { document } = createFakeDom();
  const root = document.createElement("div");
  const found = renderMpzp(document, root, data);
  return { root, found, inputs: root.querySelectorAll("input") };
};

test("wpisane oznaczenie trafia do danych działki i zastępuje uwagę o braku przeznaczenia", t => {
  t.after(() => setPlanSymbol(ID, {}));
  const parcel = { id: ID, notices: [NO_ZONE_NOTICE, "Inna uwaga"], fields: [["Gmina", "Testowa"], ["Zagospodarowanie (MPZP)", "Plan testowy"]] };
  assert.equal(withPlanSymbol(parcel), parcel);
  setPlanSymbol(ID, { symbol: " 02  P,U ", opis: "produkcja i usługi" });
  const result = withPlanSymbol(parcel);
  assert.deepEqual(result.fields, [["Gmina", "Testowa"], ["Zagospodarowanie (MPZP)", "Plan testowy\nOznaczenie z rysunku planu: 02 P,U – produkcja i usługi"]]);
  assert.deepEqual(result.notices, ["Inna uwaga"]);
  assert.equal(parcel.notices.length, 2, "dane źródłowe zostają bez zmian");
  assert.equal(withPlanSymbol({ ...parcel, id: "998877_2.0001.13" }).notices.length, 2, "wpis dotyczy tylko swojej działki");
  setPlanSymbol(ID, { symbol: " ", opis: "" });
  assert.equal(planSymbolText(ID), "");
});

test("rysunek planu dochodzi do danych działki także bez wpisanego oznaczenia", () => {
  const parcel = { id: ID, fields: [["Zagospodarowanie (MPZP)", "Plan testowy"]] };
  const drawing = { image: "data:image/png;base64,AA==", source: "GUGiK / Geoportal" };
  setPlanDrawing(ID, drawing);
  assert.deepEqual(withPlanSymbol(parcel), { ...parcel, planDrawing: { id: ID, ...drawing } });
  setPlanSymbol(ID, { symbol: "3MN" });
  assert.equal(withPlanSymbol(parcel).planDrawing.id, ID);
  assert.match(withPlanSymbol(parcel).fields[0][1], /3MN$/);
  setPlanSymbol(ID, {});
  setPlanDrawing(ID, null);
  assert.equal(withPlanSymbol(parcel), parcel);
});

test("popup od razu ma rysunek i pole, a symbol z tekstu źródła ich nie wymaga", t => {
  t.after(() => setPlanSymbol(ID, {}));
  const base = { geometry, parcelId: ID, drawingOptions: failing };
  const { root, inputs } = show({ ...base, plans: [{ tytul: "Plan testowy" }] });
  const details = root.querySelector("details");
  assert.equal(details.open, true);
  assert.equal(details.hidden, false);
  assert.equal(inputs.length, 2);
  inputs[0].value = "3MN";
  inputs[0].dispatch("input");
  assert.equal(root.children[0].textContent, "Oznaczenie z rysunku planu: 3MN");
  assert.equal(root.children[0].hidden, false);
  assert.equal(show({ ...base, plans: [{ tytul: "Plan testowy" }] }).inputs[0].value, "3MN", "wpis zostaje po ponownym kliknięciu działki");
  setPlanSymbol(ID, {});
  assert.equal(show({ ...base, plans: [{ tytul: "Plan testowy", zone: "3U – Usługi" }] }).inputs.length, 0);
  const none = show({ ...base, plans: [], mpzp: null });
  assert.equal(none.found, false);
  assert.equal(none.root.querySelector("details").hidden, true, "bez planu i rysunku blok jest ukryty");
  assert.equal(none.root.children.at(-1).hidden, true, "pole też jest ukryte");
});

test("link do uchwały stoi pod polem na opis i nie powtarza się na dole", () => {
  const base = { geometry, parcelId: ID, drawingOptions: failing };
  const act = (number, href) => ({ tytul: "Plan " + number, uchwala: number, links: [{ label: "Uchwała", href }, { label: "GML", href: href + ".gml" }] });
  const names = node => node.querySelectorAll("a").map(anchor => anchor.textContent);
  const one = show({ ...base, plans: [act("I/1/2020", "https://example.org/a")] }).root;
  const form = one.children.find(node => node.className === "dzialki-mpzp-symbol");
  assert.deepEqual(names(form), ["Otwórz uchwałę"]);
  assert.deepEqual(names(one), ["Otwórz uchwałę", "GML"]);
  const two = show({ ...base, plans: [act("Uchwała nr I/1/2020", "https://example.org/a"), act("II/2/2021", "https://example.org/b")] }).root;
  assert.deepEqual(names(two), ["Otwórz uchwałę I/1/2020", "Otwórz uchwałę II/2/2021", "GML", "GML"]);
  assert.deepEqual(names(show({ ...base, plans: [act("I/1/2020", "javascript:alert(1)")] }).root), []);
  const page = (href, ...more) => show({ ...base, plans: [{ tytul: "Plan testowy", links: [{ label: "Dokument planu", href }, ...more] }] }).root;
  const named = page("https://example.org/plan", { label: "GML", href: "https://example.org/a.gml" });
  assert.deepEqual(names(named.children.find(node => node.className === "dzialki-mpzp-symbol")), ["Dokument planu"]);
  assert.deepEqual(names(named), ["Dokument planu", "GML"]);
  assert.deepEqual(names(page("https://example.org/a", { label: "Uchwała", href: "https://example.org/a" })), ["Otwórz uchwałę"], "ten sam adres jest raz");
  const titled = (tytul, href) => ({ tytul, links: [{ label: "Dokument planu", href }] });
  const pair = show({ ...base, plans: [titled("UCHWAŁA NR IV/24/148 RADY GMINY", "https://example.org/a"), titled("Plan wsi Testowa", "https://example.org/b")] }).root;
  assert.deepEqual(names(pair), ["Dokument planu IV/24/148", "Dokument planu – Plan wsi Testowa"], "numer jest też w samym tytule");
  const bare = show({ parcelId: ID, plans: [act("I/1/2020", "https://example.org/a")] });
  assert.equal(bare.inputs.length, 2, "pola są także bez kształtu działki");
  assert.deepEqual(names(bare.root), ["Otwórz uchwałę", "GML"]);
  const known = show({ ...base, plans: [{ ...act("I/1/2020", "https://example.org/a"), zone: "3U" }] }).root;
  assert.deepEqual(names(known), ["Uchwała", "GML"], "gdy symbol podało źródło, układ zostaje bez zmian");
});

test("po rysunku krajowym pytana jest usługa gminy, a awaria obu daje ponowienie", async () => {
  const asked = [];
  const { root } = show({ geometry, parcelId: ID, plans: [{ tytul: "Plan testowy" }],
    drawingSource: { endpoint: "https://wms.example.com/mpzp", layers: ["plan"], crs: "EPSG:3857" },
    drawingOptions: { fetchImpl: async url => { asked.push(new URL(url).hostname); return new Response(null, { status: 503 }); } } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(asked, ["mapy.geoportal.gov.pl", "wms.example.com"]);
  assert.match(root.textContent, /Nie udało się wczytać rysunku/);
  const buttons = root.querySelectorAll("button");
  assert.deepEqual(buttons.map(button => [button.textContent, button.hidden]), [["Oddal", true], ["Przybliż", true], ["Na całe okno", true], ["Spróbuj ponownie", false]]);
  const width = url => { const [west, , east] = new URL(url).searchParams.get("bbox").split(",").map(Number); return east - west; };
  assert.ok(Math.abs(width(mpzpDrawing(geometry, undefined, 2).url) / width(mpzpDrawing(geometry).url) - 2) < 1e-9);
});

test("rysunek samego sąsiedztwa nie zastępuje rysunku działki", () => {
  const width = 10, pixels = new Uint32Array(100), frame = [3.2, 3.2, 3, 3];
  assert.equal(drawnInFrame(pixels, width, 10, frame), false);
  pixels[0] = 0xff0000ff;
  pixels[4 * width + 4] = 0xffffffff;
  assert.equal(drawnInFrame(pixels, width, 10, frame), false, "białe tło to nie rysunek");
  pixels[5 * width + 5] = 0xff000000;
  assert.equal(drawnInFrame(pixels, width, 10, frame), true);
  const [left, top, across, down] = mpzpDrawing(geometry).frame;
  assert.ok(Math.abs(left * 2 + across - 620) < 0.01 && Math.abs(top * 2 + down - 420) < 0.01, "działka leży na środku obrazu");
});

test("mała działka może być oddalona, a ogromna zaczyna od widocznego zbliżenia", async () => {
  const parcel = side => ({ type: "Polygon", coordinates: [[[17, 53], [17 + side, 53], [17 + side, 53 + side], [17, 53 + side], [17, 53]]] });
  assert.equal(mpzpDrawing(parcel(0.0003)).visible, true);
  assert.equal(mpzpDrawing(parcel(0.0003), undefined, 4).visible, true);
  assert.equal(mpzpDrawing(parcel(0.0003), undefined, 4).width, 1240);
  assert.equal(mpzpDrawing(parcel(0.008)).visible, false);
  const asked = [];
  show({ geometry: parcel(0.008), parcelId: ID, plans: [{ tytul: "Plan testowy" }],
    drawingOptions: { fetchImpl: async url => { asked.push(url); return new Response(null, { status: 503 }); } } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(asked, [mpzpDrawing(parcel(0.008), undefined, 0.25).url]);
});

test("przypomnienie o przeznaczeniu terenu jest przy działce na liście, a nie w okienku na mapie", async t => {
  const { document } = createFakeDom();
  setParcelReportLocation("mpzp-przypomnienie");
  let notices = [NO_ZONE_NOTICE];
  const report = mountParcelPdf(document.body, { getMapNode: () => null, verification: createPropertyVerification(),
    readParcel: async () => ({ id: ID, notices, fields: [["Zagospodarowanie (MPZP)", "Plan testowy"]] }) });
  t.after(() => { report.cleanup(); setParcelReportLocation("mpzp-przypomnienie-koniec"); });
  assert.deepEqual(await report.addParcel({ id: ID }), { message: "Działka " + ID + " jest na liście raportu.", state: "success" });
  const list = () => document.getElementById("dzialki-pdf-parcels").textContent;
  assert.ok(list().includes(NO_ZONE_NOTICE));
  notices = [NO_ZONE_NOTICE, "Inna uwaga."];
  assert.deepEqual(await report.addParcel({ id: ID }), { message: "Działka " + ID + " jest na liście raportu. Inna uwaga.", state: "warning" });
  assert.ok(list().includes(NO_ZONE_NOTICE) && list().includes("Inna uwaga."));
});

test("oznaczenie wpisane przed dodaniem działki i po nim trafia do jednego raportu PDF", async t => {
  const { document } = createFakeDom();
  setParcelReportLocation("mpzp-symbol");
  const drafts = [], downloads = [];
  const report = mountParcelPdf(document.body, { getMapNode: () => null, verification: createPropertyVerification(),
    readParcel: async () => ({ id: ID, notices: [NO_ZONE_NOTICE], fields: [["Zagospodarowanie (MPZP)", "Plan testowy"]] }),
    download: async parcels => { downloads.push(parcels); }, onDraft: draft => drafts.push(draft) });
  t.after(() => { report.cleanup(); setPlanSymbol(ID, {}); setParcelReportLocation("mpzp-symbol-koniec"); });
  const field = parcels => parcels[0].fields[0][1];
  setPlanSymbol(ID, { symbol: "1MN" });
  const added = await report.addParcel({ id: ID });
  assert.equal(added.state, "success");
  assert.match(field(drafts.at(-1).parcels), /rysunku planu: 1MN$/);
  let calls = 0;
  const stop = subscribePlanSymbols(() => { calls += 1; });
  setPlanSymbol(ID, { symbol: "2MN", opis: "zabudowa jednorodzinna" });
  stop();
  assert.equal(calls, 1);
  assert.match(field(drafts.at(-1).parcels), /rysunku planu: 2MN – zabudowa jednorodzinna$/);
  document.getElementById("dzialki-pdf-save").click();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.match(field(downloads[0]), /2MN/);
  document.getElementById("dzialki-pdf-remove-parcel-0").click();
  assert.equal(report.hasDraft(), false, "usuwanie działa na właściwej liście");
});
