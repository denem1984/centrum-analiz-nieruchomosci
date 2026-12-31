import test from "node:test";
import assert from "node:assert/strict";
import { buildDraftInfoUrl, buildDraftShapeUrl, draftParcelAreas, draftPogAt, parseDraftInfo, parseDraftShapes } from "../app/js/modules/dzialki/pog-draft.js";
import { addParcelZones, loadPogReport, pogReport } from "../app/js/modules/dzialki/pog-info.js";
import { renderAdoptedPog } from "../app/js/modules/dzialki/planning-popup.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const signal = new AbortController().signal, SPACE = "PL.ZIPPZP.10/998877-POG";
const layer = (name, fields) => '<Layer Name="' + name + '">' + Object.entries({ Status: "w opracowaniu", "Przestrzeń nazw": SPACE, ...fields })
  .map(([key, value]) => '<Attribute Name="' + key + '">' + value + "</Attribute>").join("\n") + "</Layer>";
const zone = (symbol, fields) => layer("strefaPlanistyczna", { Oznaczenie: symbol, Nazwa: "strefa testowa", "Maksymalna wysokość zabudowy": "10.0", ...fields });
const act = layer("aktPlanowaniaprzestrzennego", { Tytuł: "PLAN OGÓLNY GMINY TESTOWO", "Obowiązuje od": "2026-07-01" });
const collection = (...items) => "<FeatureCollection>" + items.join("") + "</FeatureCollection>";
// Działka 100 × 100 m, a rysunek obejmuje 102 × 102 m wokół niej.
const geometry = { type: "Polygon", coordinates: [[[1000, 2000], [1100, 2000], [1100, 2100], [1000, 2100], [1000, 2000]]] };
const loadProjection = async () => point => point;
const FRAME = [999, 1999, 1101, 2101];
const px = value => value / 102 * 2000;
const path = (west, south, east, north, fill = "rgb(85%,70%,45%)") => {
  const [x0, x1, y0, y1] = [px(west - 999), px(east - 999), px(2101 - north), px(2101 - south)];
  return '<path style=" stroke:none;fill-rule:evenodd;fill:' + fill + ';fill-opacity:1;" d="M ' + [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(point => point.join(" ")).join(" L ") + " Z M " + x0 + " " + y0 + ' "/>';
};
const svg = (...items) => '<svg width="2000pt" viewBox="0 0 2000 2000" version="1.1"><g>' + items.join("") + "</g></svg>";
const network = (drawing, describe, { urls = [], infill = svg() } = {}) => async url => {
  urls.push(url);
  const params = new URL(url).searchParams;
  if (params.get("REQUEST") === "GetMap" && params.get("LAYERS") === "obszarUzupelnieniaZabudowy") return infill === null ? new Response(null, { status: 503 }) : new Response(infill);
  if (params.get("REQUEST") === "GetMap") return drawing === null ? new Response(null, { status: 503 }) : new Response(drawing);
  const [west, south] = params.get("BBOX").split(",").map(Number);
  return new Response(describe(west + 0.5, south + 0.5));
};
const point = { lng: 1050, lat: 2050 };
const read = async fetchImpl => {
  const options = { signal, fetchImpl, loadProjection };
  const result = await draftPogAt(point, options);
  return addParcelZones(result, "pogDraftGugik", draftParcelAreas({ ...options, geometry }));
};

test("adresy zapytań do GUGiK mają układ metrowy, a błąd usługi nie udaje braku projektu", () => {
  const info = new URL(buildDraftInfoUrl([500000, 600000])).searchParams, shape = new URL(buildDraftShapeUrl(FRAME)).searchParams;
  assert.deepEqual([info.get("BBOX"), info.get("SRS"), info.get("INFO_FORMAT")], ["499999.50,599999.50,500000.50,600000.50", "EPSG:2180", "text/xml"]);
  assert.deepEqual([shape.get("BBOX"), shape.get("FORMAT"), shape.get("TRANSPARENT")], ["999.00,1999.00,1101.00,2101.00", "image/svg+xml", "TRUE"]);
  assert.match(new URL(buildDraftShapeUrl(FRAME, "obszarUzupelnieniaZabudowy")).searchParams.get("SLD_BODY"), /<Name>obszarUzupelnieniaZabudowy<\/Name>.*<PolygonSymbolizer><Fill>/);
  assert.throws(() => buildDraftShapeUrl(FRAME, "inna"));
  assert.throws(() => buildDraftInfoUrl([NaN, 1]));
  for (const answer of ["", "<html></html>", "<ServiceExceptionReport><ServiceException/></ServiceExceptionReport>"]) assert.throws(() => parseDraftInfo(answer));
  assert.throws(() => parseDraftShapes("<ServiceException/>", FRAME));
  assert.deepEqual(parseDraftInfo(collection()), { zones: [], infill: [], space: undefined, plan: null });
});

test("opis punktu bierze najnowszą wersję i pomija zakończone", () => {
  const data = parseDraftInfo(collection(zone("4SJ", { "Wersja id": "20260101", "Maksymalna wysokość zabudowy": "8.0" }), zone("4SJ", { "Wersja id": "20260301" }),
    zone("9SU", { "Koniec wersji obiektu": "2026-02-01" }), layer("obszarUzupelnieniaZabudowy", { Oznaczenie: "2OUZ" }), act));
  assert.deepEqual(data.zones.map(item => [item.oznaczenie, item.maksWysokoscZabudowy]), [["4SJ", "10 m"]]);
  assert.deepEqual([data.infill, data.plan.tytul, data.plan.wersjaOd], [["2OUZ"], "PLAN OGÓLNY GMINY TESTOWO", "2026-07-01"]);
});

test("działka dostaje wszystkie strefy projektu z udziałami, bez znaczków, tła i sąsiedniej gminy", async () => {
  const urls = [];
  const drawing = svg('<rect x="0" y="0" width="2000" height="2000" style="fill:rgb(100%,100%,100%);"/>', path(990, 1990, 1060, 2110), path(1060, 1990, 1085, 2110), path(1085, 1990, 1110, 2110),
    path(1010, 2010, 1020, 2020, "rgb(0%,0%,0%)"), '<path style="fill:none;stroke-width:0.26;" d="M 0 0 L 9 9 L 0 9 Z"/>', '<path style="fill:rgb(0%,0%,0%);" d="M 0 0 C 1 1 2 2 3 3 Z"/>');
  const data = await read(network(drawing, east => collection(east < 1060 ? zone("1SJ") : east < 1085 ? zone("2SU") : zone("7SR", { "Przestrzeń nazw": "PL.ZIPPZP.11/998878-POG" }), act), { urls }));
  assert.deepEqual(data.zones.map(item => [item.oznaczenie, Math.round(item.udzial * 100), item.atPoint]), [["1SJ", 60, true], ["2SU", 25, false]]);
  assert.equal(data.wholeParcel, true);
  assert.deepEqual([data.wholeInfill, data.infill], [true, []]);
  assert.equal(urls.length, 6, "opis punktu, dwa rysunki i po jednym pytaniu o każdą strefę");
  const { document } = createFakeDom(), root = document.createElement("div");
  renderAdoptedPog(document, root, data);
  assert.match(root.textContent, /1SJ.*Udział: ok\. 60% działki, razem z klikniętym punktem.*wysokość zabudowy: 10 m.*2SU.*ok\. 25% działki.*Plan ogólny gminy Testowo.*Status: w opracowaniu.*Źródło: GUGiK/);
});

test("jedna strefa na całym rysunku jest prostokątem, a dwie części tej samej strefy są sumowane", async () => {
  const whole = await read(network(svg('<rect x="0" y="0" width="2000" height="2000" style="fill:rgb(85%,70%,45%);stroke:none;"/>'), () => collection(zone("1SJ"))));
  assert.deepEqual(whole.zones.map(item => [item.oznaczenie, item.udzial > 0.999]), [["1SJ", true]]);
  const split = await read(network(svg(path(990, 1990, 1030, 2110), path(1030, 1990, 1040, 2110), path(1040, 1990, 1110, 2110)), east => collection(zone(east > 1030 && east < 1040 ? "2SU" : "1SJ"))));
  assert.deepEqual(split.zones.map(item => [item.oznaczenie, Math.round(item.udzial * 100)]), [["1SJ", 90], ["2SU", 10]]);
});

test("obszar uzupełnienia zabudowy ma udział w działce, a bez kształtu zostaje jeden punkt", async () => {
  const whole = svg(path(990, 1990, 1110, 2110)), ouz = symbol => layer("obszarUzupelnieniaZabudowy", { Oznaczenie: symbol });
  const describe = (east, north) => collection(zone("1SJ"), ...(east < 1070 && north < 2080 ? [ouz("2OUZ")] : []));
  const text = data => { const { document } = createFakeDom(), root = document.createElement("div"); renderAdoptedPog(document, root, data); return root.textContent; };
  const data = await read(network(whole, describe, { infill: svg(path(990, 1990, 1070, 2080)) }));
  assert.deepEqual(data.infill.map(item => [item.oznaczenie, Math.round(item.udzial * 100)]), [["2OUZ", 56]]);
  assert.match(text(data), /Obszar uzupełnienia zabudowy: 2OUZ \(ok\. 56% działki\)/);
  const outside = await read(network(whole, east => collection(zone("1SJ"), ...(east < 1030 ? [ouz("3OUZ")] : [])), { infill: svg(path(990, 1990, 1030, 2110)) }));
  assert.deepEqual(outside.infill.map(item => [item.oznaczenie, Math.round(item.udzial * 100)]), [["3OUZ", 30]], "kliknięty punkt leży poza obszarem");
  // Brak odpowiedzi albo rysunek sprzeczny z opisem punktu.
  for (const infill of [null, svg(), "<ServiceExceptionReport/>"]) {
    const point = await read(network(whole, describe, { infill }));
    assert.deepEqual([point.wholeParcel, point.wholeInfill, point.infill], [true, false, ["2OUZ"]]);
    assert.match(text(point), /Obszar uzupełnienia zabudowy: 2OUZ(?! \()/);
  }
});

test("niejasny lub niedostępny rysunek zostawia odczyt w jednym punkcie", async () => {
  const half = svg(path(990, 1990, 1045, 2110), path(1045, 1990, 1110, 2110));
  for (const [drawing, describe] of [
    [null, () => collection(zone("1SJ"))],
    [svg(), () => collection(zone("1SJ"))],
    ["<ServiceExceptionReport/>", () => collection(zone("1SJ"))],
    // Dwie wersje projektu nakładają się na siebie.
    [half, east => east === 1050 ? collection(zone("1SJ")) : collection(zone("1SJ"), zone("2SU"))],
    [half, east => collection(zone(east === 1050 ? "1SJ" : "5SN"))],
  ]) {
    const data = await read(network(drawing, describe));
    assert.deepEqual([data.wholeParcel, data.zones.map(item => item.oznaczenie)], [false, ["1SJ"]]);
  }
});

test("raport opisuje projekt z GUGiK tylko wtedy, gdy inne źródła nie mają planu", async () => {
  // Rejestr przyjmuje tylko prawdziwe współrzędne, więc ta sama działka jest tu zapisana w stopniach.
  const project = async () => ([x, y]) => [1050 + (x - 19) * 1000, 2050 + (y - 52) * 1000];
  const degrees = { type: "Polygon", coordinates: geometry.coordinates.map(ring => ring.map(([x, y]) => [19 + (x - 1050) / 1000, 52 + (y - 2050) / 1000])) };
  const drawing = svg(path(990, 1990, 1060, 2110), path(1060, 1990, 1110, 2110));
  const load = async ({ gugik, features = [] }) => {
    let asked = 0;
    const report = pogReport(await loadPogReport({ lng: 19, lat: 52 }, "998877_1.0001.1", { signal, geometry: degrees, loadProjection: project, retryDelay: 1, fetchImpl: async (url, options) => {
      const { host, pathname, searchParams } = new URL(url);
      if (host === "integracja.gugik.gov.pl") return Response.json({ data: [] });
      if (host === "mapy.geoportal.gov.pl") { asked += 1; return gugik(url, options); }
      if (pathname.includes("wfs")) return new Response('<wfs:FeatureCollection numberMatched="0" numberReturned="0"/>');
      return Response.json({ type: "FeatureCollection", features: searchParams.get("LAYERS").includes("PrawnieWiazacy") ? features : [] });
    } }));
    return { ...report, asked };
  };
  const describe = east => collection(zone(east < 1060 ? "1SJ" : "2SU"), layer("obszarUzupelnieniaZabudowy", { Oznaczenie: "2OUZ" }), act);
  const { text, notices } = await load({ gugik: network(drawing, describe) });
  assert.match(text, /^PROJEKT – nie obowiązuje: Plan ogólny gminy Testowo\nStrefa 1SJ – strefa testowa · ok\. 60% działki · maks\. wysokość zabudowy 10 m\nStrefa 2SU – strefa testowa · ok\. 40% działki/);
  assert.match(text, /Obszar uzupełnienia zabudowy: 2OUZ · odczyt w jednym punkcie działki\nŹródło: GUGiK$/);
  assert.match(notices.join("\n"), /tylko projekt planu ogólnego[\s\S]*Obszar uzupełnienia zabudowy odczytano tylko w jednym punkcie/);
  assert.doesNotMatch(notices.join("\n"), /Strefy planu ogólnego odczytano tylko/);
  const area = await load({ gugik: network(drawing, describe, { infill: svg(path(990, 1990, 1110, 2110)) }) });
  assert.match(area.text, /\nObszar uzupełnienia zabudowy: 2OUZ \(cała działka\)\n/);
  assert.doesNotMatch(area.notices.join("\n"), /odczytano tylko/);
  const single = await load({ gugik: network(null, describe) });
  assert.match(single.text, /Strefa 1SJ – strefa testowa · odczyt w jednym punkcie działki · maks\. wysokość zabudowy 10 m/);
  assert.match(single.notices.join(), /Strefy planu ogólnego odczytano tylko w jednym punkcie/);
  const silent = await load({ gugik: async () => new Response(null, { status: 503 }) });
  assert.equal(silent.text, "");
  assert.match(silent.notices.join(), /Część informacji o planie ogólnym jest niedostępna/);
  const adopted = await load({ gugik: network(drawing, describe), features: [{ properties: { Tytuł: "Plan A" } }, { properties: { Oznaczenie: "2SO" } }] });
  assert.equal(adopted.asked, 0);
  assert.match(adopted.text, /^UCHWALONY: Plan A/);
});
