import test from "node:test";
import assert from "node:assert/strict";
import { buildPogAreaUrl, limitText, parcelPogAreas, parseCityAreas, parsePogAreas, shareCalculator } from "../app/js/modules/dzialki/pog-parcel.js";
import { addParcelZones, CITY_POG, loadPogReport, pogReport } from "../app/js/modules/dzialki/pog-info.js";
import { renderAdoptedPog } from "../app/js/modules/dzialki/planning-popup.js";
import { titleText } from "../app/js/modules/dzialki/pog-acts.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const PLAN = "PL.ZIPPZP.10_998877-POG_1POG_20260101T000000";
const square = (e, n, width, height = width) => [[e, n], [e + width, n], [e + width, n + height], [e, n + height], [e, n]];
const posList = ring => "<gml:posList>" + ring.map(([e, n]) => n + " " + e).join(" ") + "</gml:posList>";
const zone = (symbol, rings, { plan = "998877-POG/1POG", status = "legalForce", extra = "" } = {}) => "<wfs:member><app-pog:StrefaPlanistyczna>"
  + "<app-pog:oznaczenie>" + symbol + "</app-pog:oznaczenie>" + extra + '<app-pog:status xlink:href="https://example.org/ProcessStepGeneralValue/' + status + '" xlink:title="x"/>'
  + "<app-pog:geometria>" + rings.map(posList).join("") + '</app-pog:geometria><app-pog:plan xlink:href="https://example.org/app/PL.ZIPPZP.10/' + plan + '"/>'
  + '<app-pog:nazwa xlink:href="x" xlink:title="strefa testowa"/><app-pog:maksWysokoscZabudowy uom="m">10.0</app-pog:maksWysokoscZabudowy>'
  + "<app-pog:maksNadziemnaIntensywnoscZabudowy>0.5</app-pog:maksNadziemnaIntensywnoscZabudowy></app-pog:StrefaPlanistyczna></wfs:member>";
const collection = (items, matched = items.length) => '<wfs:FeatureCollection numberMatched="' + matched + '" numberReturned="' + items.length + '">' + items.join("") + "</wfs:FeatureCollection>";
// Działka 100 × 100 m; układ „stopnie” równa się tu metrom, więc odwzorowanie niczego nie zmienia.
const geometry = { type: "Polygon", coordinates: [square(1000, 2000, 100)] };
const loadProjection = async () => point => point;
const signal = new AbortController().signal;
const reader = fetchImpl => parcelPogAreas({ geometry, teryt: "998877", signal, fetchImpl, loadProjection });
const adopted = { service: "ru", plan: { id: PLAN } };

test("tytuł i status planu pisane wielkimi literami okienko zapisuje zwykłymi, a nazwy własne zostają", () => {
  for (const title of ["Plan ogólny gminy Pułtusk", "Plan ogólny miasta Gorzowa Wielkopolskiego", "Plan ogólny miasta Bielska-Białej",
    "Plan ogólny gminy miejsko-wiejskiej Nowe Miasto nad Pilicą", "Plan ogólny gminy Nowe Miasto Lubawskie", "Projekt planu ogólnego m.st. Warszawy",
    "Uchwała nr LXXII/553/26 w sprawie uchwalenia planu ogólnego miasta Krakowa", "POG gminy Łódź", "Plan ogólny"]) {
    assert.equal(titleText(title.toLocaleUpperCase("pl")), title);
    assert.equal(titleText(title), title);
  }
  for (const title of ["MPZP dla części dzielnicy Jazy w Niepołomicach", "MPZP Wola Batorska I", "MPZP terenu PKP przy ul. Długiej i Krótkiej"]) assert.equal(titleText(title.toLocaleUpperCase("pl")), title);
  assert.equal(titleText("Plan Ogólny MIASTA"), "Plan Ogólny MIASTA", "zapis mieszany zostaje bez zmian");
  assert.equal(titleText(undefined), "");
  const none = { zones: [], plan: null };
  assert.match(pogReport({ adopted: { zones: [], plan: { tytul: "PLAN OGÓLNY GMINY TESTOWO" } }, pending: none, draft: none, draftZones: [] }).text,
    /^UCHWALONY: Plan ogólny gminy Testowo\n/);
  const { document } = createFakeDom(), root = document.createElement("div");
  renderAdoptedPog(document, root, { zones: [], plan: { tytul: "PLAN OGÓLNY GMINY TESTOWO", status: "PRAWNIE WIĄŻĄCY LUB REALIZOWANY" } });
  assert.ok(root.textContent.includes("Plan ogólny gminy Testowo") && root.textContent.includes("Status: prawnie wiążący lub realizowany"));
});

test("udział liczy działkę w kształcie L, otwory i strefy rozłączne", () => {
  const share = shareCalculator([[[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100], [0, 0]]]);
  assert.ok(Math.abs(share([square(50, 0, 50)]) - 1 / 3) < 0.005);
  assert.ok(Math.abs(share([square(-10, -10, 200)]) - 1) < 1e-9);
  assert.equal(share([square(200, 0, 50)]), 0);
  const withHole = shareCalculator([square(0, 0, 100), square(25, 25, 50)]);
  assert.equal(withHole([square(25, 25, 50)]), 0);
  assert.ok(Math.abs(share([square(0, 0, 100), square(0, 0, 50)]) - 2 / 3) < 0.005, "otwór w strefie nie liczy się do strefy");
  assert.throws(() => shareCalculator([[[0, 0], [1, 0], [0, 0]]]));
});

test("adresy zapytań mają zasięg w metrach i kolejność osi wymaganą przez usługę", () => {
  const ru = new URL(buildPogAreaUrl("ru", "StrefaPlanistyczna", [1000, 2000, 1100, 2100]));
  assert.equal(ru.host, "rejestr-urbanistyczny.gov.pl");
  assert.equal(ru.searchParams.get("TYPENAMES"), "app-pog:StrefaPlanistyczna");
  assert.match(ru.searchParams.get("BBOX"), /^2000\.00,1000\.00,2100\.00,1100\.00,.*2180$/);
  const local = new URL(buildPogAreaUrl("igeomap", "ObszarUzupelnieniaZabudowy", [1, 2, 3, 4], "998877"));
  assert.equal(local.origin + local.pathname, "https://pog.igeomap.pl/cgi-bin/pog/998877");
  assert.equal(new URL(buildPogAreaUrl(CITY_POG["026401"], "StrefaPlanistyczna", [1, 2, 3, 4])).searchParams.get("geometry"), "1.00,2.00,3.00,4.00");
  assert.throws(() => buildPogAreaUrl("igeomap", "StrefaPlanistyczna", [1, 2, 3, 4], "../x"));
});

test("działka w kilku strefach dostaje wszystkie, bez sąsiedniego planu, innego statusu i starych wersji", async () => {
  const urls = [];
  const areas = reader(async url => {
    urls.push(url);
    return new Response(url.includes("ObszarUzup") ? collection([zone("1OUZ", [square(1000, 2000, 50, 100)])]) : collection([
      zone("1SU", [square(1000, 2000, 30, 100)]), zone("2SO", [square(1030, 2000, 500, 100)]),
      zone("9SJ", [square(1000, 2000, 100)], { plan: "998878-POG/1POG" }), zone("8SJ", [square(1000, 2000, 100)], { plan: "998877-POG/11POG" }),
      zone("7SJ", [square(1000, 2000, 100)], { status: "elaboration" }),
      zone("6SJ", [square(1000, 2000, 100)], { extra: "<app-pog:koniecWersjiObiektu>2026-01-01</app-pog:koniecWersjiObiektu>" }),
      zone("5SN", [square(1100, 2000, 50)])]));
  });
  const found = await areas(adopted, "pogAdopted");
  assert.deepEqual(found.zones.map(item => [item.oznaczenie, Math.round(item.udzial * 100)]), [["2SO", 70], ["1SU", 30]]);
  assert.deepEqual([found.zones[0].nazwa, found.zones[0].maksWysokoscZabudowy, found.zones[0].maksNadziemnaIntensywnoscZabudowy], ["strefa testowa", "10 m", "0,5"]);
  assert.equal(Math.round(found.infill[0].udzial * 100), 50);
  assert.equal((await areas({ service: "ru", plan: null }, "pogDraftRu")).zones[0].oznaczenie, "7SJ");
  assert.equal(urls.length, 2, "statusy korzystają z tej samej odpowiedzi");
});

test("kolejne porcje stref są łączone, a niepełny wynik nie daje udziałów", async () => {
  const items = Array.from({ length: 12 }, (_, i) => zone(i + 1 + "SU", [square(1000 + i * 10, 2000, 10, 100)]));
  const paged = limit => async url => {
    if (url.includes("ObszarUzup")) return new Response(null, { status: 503 });
    const start = Number(new URL(url).searchParams.get("STARTINDEX") ?? 0);
    return new Response(collection(start >= limit ? [] : items.slice(start, start + 10), 12));
  };
  const found = await reader(paged(99))(adopted, "pogAdopted");
  assert.equal(found.zones.length, 10, "dwie ostatnie strefy leżą poza działką");
  assert.equal(found.infill, null);
  await assert.rejects(reader(paged(10))(adopted, "pogAdopted"), /Nie pobrano wszystkich/);
  let asked = 0;
  await assert.rejects(reader(async () => { asked += 1; return new Response(collection(items.slice(0, 10), 305)); })(adopted, "pogAdopted"));
  assert.equal(asked, 2, "po jednym zapytaniu o strefy i o obszar uzupełnienia");
  assert.throws(() => parsePogAreas("<ows:ExceptionReport/>"));
  assert.throws(() => parsePogAreas(collection([zone("1SU", [])])));
});

const report = async ({ zones, fail = false }) => pogReport(await loadPogReport({ lat: 52, lng: 19 }, "998877_1.0001.1", { signal, geometry, loadProjection, DOMParser: null,
  fetchImpl: async url => {
    const { host, pathname, searchParams } = new URL(url);
    if (host === "integracja.gugik.gov.pl") return Response.json({ data: [] });
    if (pathname.includes("wfs")) {
      const type = searchParams.get("TYPENAMES");
      if (!type) return new Response('<wfs:FeatureCollection numberMatched="0" numberReturned="0"/>');
      return fail ? new Response(null, { status: 503 }) : new Response(collection(type.includes("Strefa") ? zones : []));
    }
    return Response.json({ type: "FeatureCollection", features: searchParams.get("LAYERS").includes("PrawnieWiazacy")
      ? [{ properties: { Tytuł: "Plan A", Identyfikator: PLAN } }, { properties: { Oznaczenie: "2SO" } }] : [] });
  } }));

test("raport wymienia wszystkie strefy z udziałem, styk i część bez strefy", async () => {
  const { text, notices } = await report({ zones: [zone("1SU", [square(1000, 2000, 30, 100)]), zone("2SO", [square(1030, 2000, 50, 100)]), zone("3SN", [square(1080, 2000, 0.5, 100)])] });
  assert.match(text, /Strefa 2SO – strefa testowa · ok\. 50% działki · maks\. wysokość zabudowy 10 m[\s\S]*Strefa 1SU – strefa testowa · ok\. 30% działki/);
  assert.match(text, /Styk ze strefami: 3SN – ok\. 50 m² \(poniżej 1% działki, może wynikać z niedokładności granic\)/);
  assert.match(text, /Pozostała część \(ok\. (19|20)% działki\): źródło nie podaje strefy/);
  assert.match(text, /Obszar uzupełnienia zabudowy: źródło nie wskazało go na działce/);
  assert.deepEqual(notices, []);
  assert.match((await report({ zones: [zone("2SO", [square(900, 1900, 500)])] })).text, /Strefa 2SO – strefa testowa · cała działka/);
});

test("okienko pokazuje wszystkie strefy z udziałem, a bez granic zaznacza odczyt w punkcie", async () => {
  const { document } = createFakeDom(), root = document.createElement("div");
  const profile = '<app-pog:profilPodstawowy xlink:href="x" xlink:title="teren A"/><app-pog:profilPodstawowy xlink:href="y" xlink:title="teren B"/>';
  const point = { service: "ru", source: "Rejestr", plan: { id: PLAN, tytul: "Plan A" }, infill: ["1OUZ"], zones: [{ oznaczenie: "1SU", nazwa: "STREFA USŁUGOWA", maksWysokoscZabudowy: "12 m" }] };
  const read = fail => reader(async url => fail ? new Response(null, { status: 503 }) : new Response(url.includes("ObszarUzup") ? collection([zone("1OUZ", [square(1000, 2000, 50, 100)])])
    : collection([zone("1SU", [square(1000, 2000, 30, 100)]), zone("2SO", [square(1030, 2000, 50, 100)], { extra: profile })])));
  renderAdoptedPog(document, root, point);
  assert.doesNotMatch(root.textContent, /Udział|Odczyt/);
  renderAdoptedPog(document, root, await addParcelZones(point, "pogAdopted", read()));
  assert.equal(root.textContent.match(/Plan A/g).length, 1, "drugi odczyt zastępuje pierwszy");
  assert.match(root.textContent, /2SO.*Udział: ok\. 50% działki.*teren A, teren B.*1SU.*strefa usługowa.*Udział: ok\. 30% działki, razem z klikniętym punktem.*12 m/);
  assert.match(root.textContent, /Pozostała część \(ok\. 20% działki\).*zabudowy: 1OUZ \(ok\. 50% działki\)/);
  for (const areas of [read(true), null]) {
    renderAdoptedPog(document, root, await addParcelZones(point, "pogAdopted", areas));
    assert.match(root.textContent, /1SU.*Odczyt tylko w klikniętym punkcie.*zabudowy: 1OUZ/);
  }
  assert.equal(await addParcelZones({ zones: [], plan: null }, "pogAdopted", read()), null);
  const border = await addParcelZones({ ...point, zones: [...point.zones, { oznaczenie: "2SO" }] }, "pogAdopted", read());
  assert.equal(border.zones.some(item => item.atPoint), false, "na granicy stref nie wiadomo, w której leży punkt");
  const [local] = parsePogAreas(collection([zone("1SU", [square(0, 0, 1)], { extra: "<ms:profilpodstawowy_title>teren C</ms:profilpodstawowy_title>" })]));
  const [city] = parseCityAreas({ features: [{ attributes: { OZNACZENIE: "1SU", PROFILDODA: "teren D,teren E" }, geometry: { rings: [] } }] });
  assert.deepEqual([local.profilPodstawowy, city.profilDodatkowy], ["teren C", "teren D,teren E"]);
});

test("fragment wielkości działki budowlanej na dużej działce ma powierzchnię, a nie dopisek o niedokładności", async () => {
  // 1000 × 1000 m: strefa 30 × 40 m to 0,12%, 15 × 15 m to 0,02%, a paski 0,6 × 1000 m i 0,05 × 1000 m to błąd granic.
  const large = { type: "Polygon", coordinates: [square(1000, 2000, 1000)] };
  const read = parcelPogAreas({ geometry: large, teryt: "998877", signal, loadProjection, fetchImpl: async url => new Response(url.includes("ObszarUzup")
    ? collection([zone("7OUZ", [square(1000, 2000, 30, 40)])])
    : collection([zone("1SO", [square(900, 1900, 2000)]), zone("2SJ", [square(1000, 2000, 30, 40)]), zone("3SU", [square(1500, 2500, 15)]), zone("4SN", [square(1000, 2000, 0.6, 1000)]), zone("5SK", [square(1000, 2000, 0.05, 1000)])])) });
  const found = await read(adopted, "pogAdopted");
  assert.deepEqual(found.zones.map(item => item.oznaczenie), ["1SO", "2SJ", "4SN", "3SU"], "ślad poniżej 100 m² i 0,05% zostaje pominięty");
  const none = { zones: [], plan: null }, item = { ...found, source: "Rejestr", wholeParcel: true, wholeInfill: true, plan: { tytul: "Plan A" } };
  const { text } = pogReport({ adopted: item, pending: none, draft: none, draftZones: [] });
  assert.match(text, /\nStrefa 2SJ – strefa testowa · mały fragment, ok\. 1200 m² \(poniżej 1% działki\) · maks\. wysokość zabudowy 10 m · maks\. intensywność zabudowy 0,5\n/);
  assert.match(text, /Strefa 3SU – strefa testowa · mały fragment, ok\. 230 m²/);
  assert.match(text, /Strefa 1SO – strefa testowa · prawie cała działka/);
  assert.match(text, /Obszar uzupełnienia zabudowy: 7OUZ \(ok\. 1200 m², poniżej 1% działki\)/);
  assert.match(text, /\nStyk ze strefami: 4SN – ok\. 600 m² \(poniżej 1% działki, może wynikać z niedokładności granic\)\n/, "wąski pasek zachowuje dopisek");
  assert.equal(text.match(/niedokładności/g).length, 1);
  const { document } = createFakeDom(), root = document.createElement("div");
  renderAdoptedPog(document, root, item);
  assert.match(root.textContent, /POG – strefa: 2SJ.*strefa testowa.*Udział: mały fragment, ok\. 1200 m² \(poniżej 1% działki\).*Maks\. wysokość zabudowy: 10 m/);
  const other = { ...item, plan: { tytul: "PLAN A" }, zones: item.zones.map(area => ({ ...area, obszar: area.obszar + 20 })) };
  assert.doesNotMatch(pogReport({ adopted: item, pending: other, draft: none, draftZones: [] }).text, /W TRAKCIE/, "różnica kilku metrów nie rozdziela tego samego planu");
});

test("szerokość fragmentu nie zależy od kierunku ani załamania paska", () => {
  const { measure } = shareCalculator([square(0, 0, 1000)]), width = (...areas) => measure(...areas).szerokosc;
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < expected * 0.1, value + " zamiast " + expected);
  near(width([square(0, 0, 2, 1000)]), 2);
  near(width([square(0, 0, 1000, 2)]), 2);
  near(measure([square(0, 0, 1000, 2)]).obszar, 2000);
  near(width([[[0, 0], [1000, 0], [1000, 2], [2, 2], [2, 1000], [0, 1000], [0, 0]]]), 2);
  assert.ok(width([[[0, 0], [2, 0], [1000, 998], [1000, 1000], [998, 1000], [0, 2], [0, 0]]]) < 4.2, "pasek po skosie");
  near(width([square(500, 500, 40, 20)]), 20);
  assert.equal(measure([square(0, 0, 500)]).szerokosc, undefined, "większe obszary nie są mierzone");
});

test("limity zabudowy mają jeden zapis i stoją przed profilami", () => {
  const written = [["maksWysokoscZabudowy", "15m", "15 m"], ["maksWysokoscZabudowy", "12", "12 m"], ["maksNadziemnaIntensywnoscZabudowy", "1.0", "1"],
    ["maksNadziemnaIntensywnoscZabudowy", "0.75", "0,75"], ["maksUdzialPowierzchniZabudowy", "50.0%", "50%"], ["maksWysokoscZabudowy", "9 m, a dla dachów płaskich 7 m", "9 m, a dla dachów płaskich 7 m"],
    ["maksWysokoscZabudowy", "nie określa się", "nie określa się"], ["maksWysokoscZabudowy", undefined, ""]];
  for (const [key, value, expected] of written) assert.equal(limitText(key, value), expected);
  const { document } = createFakeDom(), root = document.createElement("div");
  renderAdoptedPog(document, root, { zones: [{ oznaczenie: "1SU", profilPodstawowy: "teren usług", maksWysokoscZabudowy: "15m", minUdzialPowierzchniBiologicznieCzynnej: "30.0%" }] });
  assert.match(root.textContent, /1SU.*wysokość zabudowy: 15 m.*biologicznie czynnej: 30%.*Profil podstawowy: teren usług/);
});

test("bez granic stref raport zostaje przy punkcie i mówi o tym", async () => {
  const { text, notices } = await report({ fail: true });
  assert.match(text, /Strefa 2SO · odczyt w jednym punkcie działki/);
  assert.match(notices.join(), /tylko w jednym punkcie działki/);
});
