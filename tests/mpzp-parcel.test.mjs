import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { addParcelPlans, readParcelPoint, buildPlanAreaUrl, loadParcelMpzp, mergeParcelPlans, parcelPlanLines, parsePlanAreas, planAreaEndpoint, planTitle, resolutionKey, shownPlans } from "../app/js/modules/dzialki/mpzp-parcel.js";
import { shareCalculator } from "../app/js/modules/dzialki/pog-parcel.js";
import { collectReportParcel } from "../app/js/modules/dzialki/report-data.js";
import { isAllowedPlanningRequest } from "../scripts/planning-allowlist.mjs";

const LOCAL = "https://administracja.gison.pl/zasiegi_mpzp_wfs_nazwa/testowo";
const square = (e, n, width, height = width) => [[e, n], [e + width, n], [e + width, n + height], [e, n + height], [e, n]];
const posList = ring => "<gml:posList>" + ring.map(([e, n]) => n + " " + e).join(" ") + "</gml:posList>";
const act = (title, ring, { number = "", from = "2020-01-02", status = "prawnie wiążący lub realizowany", extra = "" } = {}) => "<wfs:member><ms:app.AktPlanowaniaPrzestrzennego.MPZP>"
  + "<ms:zasiegPrzestrzenny>" + posList(ring) + "</ms:zasiegPrzestrzenny><ms:tytul>" + title + "</ms:tytul><ms:obowiazujeOd>" + from + "</ms:obowiazujeOd><ms:status>" + status + "</ms:status>"
  + "<ms:numeruchwaly>" + number + "</ms:numeruchwaly>" + extra + "</ms:app.AktPlanowaniaPrzestrzennego.MPZP></wfs:member>";
const ruAct = (title, ring, { status = "elaboration", commune = "998877" } = {}) => '<wfs:member><app-mpzp:AktPlanowaniaPrzestrzennego gml:id="PL.ZIPPZP.1_' + commune + '-MPZP_P1_20260224T000000">'
  + "<app-mpzp:mapaPodkladowa><app-mpzp:MapaPodkladowa><app-mpzp:data>2024-06-20</app-mpzp:data></app-mpzp:MapaPodkladowa></app-mpzp:mapaPodkladowa><app-mpzp:tytul>" + title + "</app-mpzp:tytul><app-mpzp:obowiazujeOd>2026-02-24</app-mpzp:obowiazujeOd>"
  + '<app-mpzp:status xlink:href="http://example.org/ProcessStepGeneralValue/' + status + '" xlink:title="x"/>' + posList(ring) + "</app-mpzp:AktPlanowaniaPrzestrzennego></wfs:member>";
const collection = items => '<wfs:FeatureCollection numberMatched="' + items.length + '" numberReturned="' + items.length + '">' + items.join("") + "</wfs:FeatureCollection>";
// Działka 100 × 100 m; stopnie równają się tu metrom, więc odwzorowanie niczego nie zmienia.
const geometry = { type: "Polygon", coordinates: [square(1000, 2000, 100)] };
const loadProjection = async () => point => point;
const signal = new AbortController().signal;
const row = (...addresses) => ({ data: [{ teryt: "998877_2", zbior: "Zbiór MPZP", uslugi: { pobierania: addresses } }] });
const server = ({ registry = row("WFS=" + LOCAL), local = [], ru = [], calls = [] } = {}) => async url => {
  calls.push(url);
  const reply = value => typeof value === "number" ? new Response(null, { status: value }) : new Response(collection(value));
  if (url.includes("/eziudp/")) return typeof registry === "number" ? new Response(null, { status: registry }) : Response.json(registry);
  if (url.startsWith(LOCAL)) return reply(local);
  if (url.includes("app-mpzp/wfs")) return reply(ru);
  return new Response(null, { status: 404 });
};
const load = settings => loadParcelMpzp({ geometry, point: { lng: 1050, lat: 2050 }, parcelId: "998877_2.0001.1", signal, retryDelay: 0, loadProjection, fetchImpl: server(settings) });

test("adres granic planów pochodzi ze spisu i tylko ze znanych platform", () => {
  assert.equal(planAreaEndpoint(row("ATOM=https://mpzp.igeomap.pl/atom", "WFS=" + LOCAL + "?"), "998877"), LOCAL);
  assert.equal(planAreaEndpoint(row("WFS=" + LOCAL.replace("https:", "http:")), "998877"), LOCAL);
  assert.equal(planAreaEndpoint(row("WFS=https://mpzp.igeomap.pl/cgi-bin/998877", "WFS=https://vmpzp.igeomap.pl/cgi-bin/plany/998877"), "998877"), null, "iGeoMap nie jest używany (D163)");
  assert.equal(planAreaEndpoint(row("WFS=https://example.org/cgi-bin/998877"), "998877"), null);
  assert.equal(planAreaEndpoint(row("WFS=" + LOCAL), "998878"), null);
  assert.throws(() => planAreaEndpoint({}, "998877"));
  assert.throws(() => buildPlanAreaUrl([1, 2, 3, 4], "https://example.org/wfs"));
  for (const url of [buildPlanAreaUrl([1, 2, 3, 4], LOCAL), buildPlanAreaUrl([1, 2, 3, 4])]) {
    assert.match(new URL(url).searchParams.get("BBOX"), /^2\.00,1\.00,4\.00,3\.00,.*2180$/);
    assert.equal(isAllowedPlanningRequest(url, "GET"), true, url);
    assert.equal(isAllowedPlanningRequest(url + "&X=1", "GET"), false);
  }
});

test("suma nakładających się planów nie liczy wspólnej części dwa razy", () => {
  const share = shareCalculator([square(0, 0, 100)]);
  assert.ok(Math.abs(share([square(0, 0, 60, 100)], [square(40, 0, 40, 100)]) - 0.8) < 0.005);
});

test("działka w dwóch planach dostaje oba udziały, bez planów uchylonych i z drugą częścią bez planu", async () => {
  const calls = [];
  const areas = await load({ calls, local: [act("Plan A", square(1000, 2000, 60, 100)), act("Plan B &amp;quot;Park&amp;quot;", square(1060, 2000, 10, 100)),
    act("Plan stary", square(1000, 2000, 100), { status: "uchylony" }), act("Plan zakończony", square(1000, 2000, 100), { extra: "<ms:obowiazujeDo>2021-01-01</ms:obowiazujeDo>" }),
    act("Plan obok", square(1100, 2000, 50))] });
  assert.deepEqual(areas.plans.map(plan => [plan.tytul, Math.round(plan.udzial * 100), plan.atPoint]), [["Plan A", 60, true], ['Plan B "Park"', 10, false]]);
  assert.deepEqual([areas.complete, areas.failed, Math.round(areas.rest * 100)], [true, false, 30]);
  assert.equal(calls.length, 2, "Rejestr nie jest pytany, gdy usługa gminy podała plan");
});

test("uszkodzony wpis w Rejestrze nie blokuje pozostałych planów", async () => {
  const register = (items, calls = []) => async url => {
    if (!url.includes("app-mpzp/wfs")) return Response.json({ data: [] });
    calls.push(url);
    const query = new URL(url).searchParams;
    if (query.get("RESULTTYPE") === "hits") return new Response('<wfs:FeatureCollection numberMatched="' + items.length + '" numberReturned="0"/>');
    const picked = query.has("COUNT") ? [items[Number(query.get("STARTINDEX"))]] : items;
    return picked.includes(null) ? new Response(null, { status: 400 }) : new Response(collection(picked));
  };
  const read = fetchImpl => loadParcelMpzp({ geometry, point: { lng: 1050, lat: 2050 }, parcelId: "998877_2.0001.1", signal, retryDelay: 0, loadProjection, fetchImpl });
  const calls = [], part = await read(register([null, ruAct("Plan A", square(1000, 2000, 60, 100), { status: "legalForce" })], calls));
  assert.deepEqual([part.plans.map(plan => [plan.tytul, Math.round(plan.udzial * 100), plan.data, plan.wersjaOd]), part.failed, part.onlyRegister, calls.length], [[["Plan A", 60, undefined, "2026-02-24"]], true, true, 4]);
  assert.equal((await read(register([null, ruAct("Plan A", square(1000, 2000, 100), { status: "legalForce" })]))).failed, false, "plan na całej działce wystarcza");
  assert.deepEqual(await read(register([null])).then(areas => [areas.plans, areas.failed]), [[], true]);
  const many = [];
  assert.equal((await read(register(Array(11).fill(null), many))).failed, true);
  assert.equal(many.length, 2, "przy wielu planach nie ma pojedynczych zapytań");
});

test("bez planu gminy Rejestr podaje projekty, ale nie plany sąsiedniej gminy", async () => {
  const ru = [ruAct("Projekt testowy", square(1000, 2000, 100)), ruAct("Plan sąsiada", square(1000, 2000, 100), { commune: "998878" })];
  const areas = await load({ ru });
  assert.deepEqual(areas.plans.map(plan => [plan.tytul, plan.etap, plan.wersjaOd]), [["Projekt testowy", "PROJEKT – nie obowiązuje", "2026-02-24"]]);
  assert.equal(areas.complete, true);
  assert.equal((await load({ registry: { data: [] }, ru })).complete, false);
  const [binding] = (await load({ registry: { data: [] }, ru: [ruAct("Plan z Rejestru", square(1000, 2000, 100), { status: "legalForce" })] })).plans;
  assert.deepEqual([binding.etap, binding.obowiazujeOd, binding.wersjaOd], [undefined, undefined, "2026-02-24"], "data z Rejestru to data wersji danych");
  assert.equal((await load({ registry: { data: [] } })).failed, false);
});

test("awaria źródła jest zgłaszana i nie udaje braku planu", async () => {
  for (const settings of [{ registry: 503 }, { local: 429 }, { local: 503 }, { ru: 503 }]) {
    const areas = await load(settings);
    assert.equal(areas.failed, true, JSON.stringify(settings));
    assert.deepEqual(areas.plans, []);
  }
});

test("numer uchwały rozpoznawany jest w różnych zapisach", () => {
  assert.deepEqual(["uchwała nr V/31/2003", "31/V/2003", "V.31.2003", "V/31/03", "Uchwała Nr XXVIII/173/01 z dnia 1.02.2001", "plan z 31.05.2021", ""].map(resolutionKey),
    ["V/31", "V/31", "V/31", "V/31", "XXVIII/173", "", ""]);
});

test("ten sam plan z punktu i z granic daje jeden wpis z przeznaczeniem i udziałem", () => {
  const areas = { plans: [{ tytul: "w sprawie planu osiedla", uchwala: "V/31/2003", obowiazujeOd: "2003-04-24", udzial: 0.6, atPoint: true }, { tytul: "Plan B", uchwala: "I/2/2010", udzial: 0.4, atPoint: false }] };
  const lines = known => parcelPlanLines({ ...mergeParcelPlans(known, areas), rest: 0 });
  assert.deepEqual(lines([{ tytul: "MPZP Osiedle", uchwala: "31/V/2003", zone: "1MN – teren zabudowy" }]),
    ["W sprawie planu osiedla · uchwała V/31/2003 · obowiązuje od 2003-04-24 · ok. 60% działki · W punkcie: 1MN – teren zabudowy", "Plan B · uchwała I/2/2010 · ok. 40% działki"]);
  assert.match(lines([{ tytul: "Osiedle", zone: "1MN" }])[0], /W punkcie: 1MN$/, "jedyny plan w punkcie");
  const other = lines([{ tytul: "MPZP Osiedle", uchwala: "IX/99/2019", zone: "1MN" }]);
  assert.equal(other.length, 3);
  assert.equal(other[2], "MPZP Osiedle · uchwała IX/99/2019 · odczyt w jednym punkcie działki · W punkcie: 1MN");
  assert.deepEqual(parcelPlanLines({ plans: [{ tytul: "Nowy", etap: "PROJEKT", udzial: 1 }], alone: [{ tytul: "Stary" }], rest: 0 }).map(line => line.split(" · ")[0]),
    ["Stary", "PROJEKT: Nowy"], "projekt stoi za planem obowiązującym");
  assert.match(parcelPlanLines({ plans: [{ tytul: "Plan C", udzial: 0.004 }], alone: [], rest: 0 })[0], /^Styk z planem: Plan C \(poniżej 1%/);
});

test("tytuł planu zaczyna się wielką literą i bez podwójnych odstępów tylko przy wyświetlaniu", () => {
  const raw = "w sprawie uchwalenia zmian  miejscowego planu Gminy Testowa", shown = "W sprawie uchwalenia zmian miejscowego planu Gminy Testowa";
  assert.equal(planTitle(raw), shown);
  assert.equal(planTitle(shown), shown);
  assert.equal(planTitle("mpzp Śródmieście"), "mpzp Śródmieście");
  assert.equal(planTitle("„Osiedle” – plan"), "„Osiedle” – plan");
  assert.equal(planTitle(undefined), "");
  const merged = mergeParcelPlans([{ tytul: raw }], { plans: [{ tytul: raw, udzial: 1, atPoint: true }] });
  assert.equal(merged.plans[0].tytul, raw, "dane planu zostają takie, jak podało źródło");
  assert.deepEqual(parcelPlanLines({ ...merged, rest: 0 }), [shown + " · cała działka"]);
  const { document } = createFakeDom(), root = document.createElement("div");
  renderMpzp(document, root, { plans: [{ tytul: raw }] });
  assert.ok(root.textContent.includes("MPZP: " + shown));
});

test("mapa sieci wod-kan bez uchwały nie stoi obok planu, ale sama nie znika", () => {
  const network = { tytul: "Wod-kan_aktualizacja_20200929", data: "2020-09-29", links: [{ label: "Uchwała", href: "" }] };
  const plan = { tytul: "Plan osiedla", uchwala: "XII/64/03" };
  const titles = (...plans) => shownPlans(plans).map(item => item.tytul);
  assert.deepEqual(titles(network, plan), ["Plan osiedla"]);
  assert.deepEqual(titles(network), [network.tytul]);
  assert.deepEqual(titles(network, { ...plan, etap: "PROJEKT" }), [network.tytul, "Plan osiedla"], "projekt nie zastępuje wpisu gminy");
  assert.equal(titles({ ...network, uchwala: "I/2/2020" }, plan).length, 2);
  assert.equal(titles({ ...network, links: [{ href: "https://example.org/u" }] }, plan).length, 2);
  const merged = mergeParcelPlans([network, plan], { plans: [{ ...plan, udzial: 1, atPoint: true }] });
  assert.equal(merged.alone.length, 1, "odczytane dane zostają bez zmian");
  assert.deepEqual(parcelPlanLines({ ...merged, rest: 0 }), ["Plan osiedla · uchwała XII/64/03 · cała działka"]);
  const { document } = createFakeDom(), root = document.createElement("div");
  renderMpzp(document, root, { plans: [network, plan] });
  assert.doesNotMatch(root.textContent, /Wod-kan/);
});

test("tytuł od MPZP nie ma podwójnej nazwy, a wielkie litery z Rejestru są zapisane zwykłymi", () => {
  const { document } = createFakeDom(), root = document.createElement("div");
  renderMpzp(document, root, { plans: [{ tytul: "MPZP DLA CZĘŚCI DZIELNICY JAZY", status: "PRAWNIE WIĄŻĄCY LUB REALIZOWANY" }, { tytul: "MPZP Testowo", etap: "PROJEKT" }, { tytul: "Osiedle" }] });
  assert.match(root.textContent, /MPZP dla części dzielnicy Jazy.*Status: prawnie wiążący lub realizowany.*PROJEKT: MPZP Testowo.*MPZP: Osiedle/);
  assert.doesNotMatch(root.textContent, /MPZP: MPZP/);
});

test("fragment planu od 100 m² na dużej działce ma powierzchnię w okienku i raporcie", async () => {
  const large = { type: "Polygon", coordinates: [square(1000, 2000, 1000)] };
  const request = { geometry: large, parcelId: "998877_2.0001.1", signal, retryDelay: 0, loadProjection, fetchImpl: server({ local: [act("Plan małego terenu", square(1000, 2000, 30, 40))] }) };
  const found = await addParcelPlans({ point: { lng: 1500, lat: 2500 }, plans: [] }, request);
  const { document } = createFakeDom(), root = document.createElement("div");
  assert.equal(renderMpzp(document, root, found), false);
  assert.match(root.textContent, /Mały fragment działki w planie: Plan małego terenu · ok\. 1200 m² \(poniżej 1% działki\)/);
  assert.doesNotMatch(root.textContent, /nie wskazały/);
  assert.equal(await addParcelPlans({ point: { lng: 1500, lat: 2500 }, plans: [{ tytul: "Osiedle" }] }, request), null, "plan z punktu zostaje bez zmian");
});

test("okienko bez planu w klikniętym punkcie czyta punkt z raportu, a z planem nie pyta drugi raz", async () => {
  const asked = [], click = { lng: 1001, lat: 2001 };
  const read = found => async point => { asked.push(point); return { plans: found(point) }; };
  const inside = await readParcelPoint(click, geometry, read(point => point === click ? [{ tytul: "Projekt", etap: "PROJEKT" }] : [{ tytul: "Plan A" }]));
  assert.deepEqual([inside.elsewhere, inside.point, inside.plans.map(plan => plan.tytul)], [true, { lng: 1050, lat: 2050 }, ["Plan A", "Projekt"]]);
  asked.length = 0;
  const direct = await readParcelPoint(click, geometry, read(() => [{ tytul: "Plan A" }]));
  assert.deepEqual([direct.elsewhere, direct.point, asked.length], [undefined, click, 1]);
  asked.length = 0;
  assert.equal((await readParcelPoint(click, geometry, read(() => []))).point, click);
  await readParcelPoint(click, undefined, read(() => []));
  assert.equal(asked.length, 3, "bez granicy działki zostaje sam kliknięty punkt");
});

test("okienko dopisuje udziały i pozostałe plany, a awaria granic nie podważa planu z punktu", async () => {
  const add = (result, settings) => addParcelPlans({ point: { lng: 1010, lat: 2010 }, ...result },
    { geometry, parcelId: "998877_2.0001.1", signal, retryDelay: 0, loadProjection, fetchImpl: server(settings) });
  const local = [act("Plan A", square(1000, 2000, 60, 100), { number: "V/31/2003" }), act("Plan B", square(1060, 2000, 10, 100))];
  const known = { plans: [{ tytul: "Osiedle", uchwala: "31/V/2003", zone: "1MN", links: [{ label: "Uchwała", href: "https://example.org/u" }] }] };
  const { document } = createFakeDom(), root = document.createElement("div");
  renderMpzp(document, root, known);
  const [zone] = root.children;
  renderMpzp(document, root, await add(known, { local }));
  assert.equal(root.children[0], zone, "reszta okienka zostaje bez zmian");
  assert.match(root.textContent, /MPZP: Osiedle.*31\/V\/2003.*Udział: ok\. 60% działki.*MPZP: Plan B.*ok\. 10% działki.*Pozostała część \(ok\. 30% działki\)/);
  assert.equal(root.querySelectorAll("a").length, 1);
  const empty = document.createElement("div");
  renderMpzp(document, empty, { plans: [] });
  assert.equal(renderMpzp(document, empty, await add({ plans: [], incomplete: true }, { local })), true);
  assert.match(empty.textContent, /Plan A.*Plan B/);
  assert.equal(await add(known, { registry: 503, ru: 503 }), null);
  assert.match((await add({ plans: [] })).emptyText, /nie wskazały obowiązującego planu miejscowego na działce/, "usługa gminy sprawdziła całą działkę, a nie jeden punkt");
  assert.equal((await add({ plans: [] }, { registry: 503, ru: 503 })).incomplete, true);
  // Usługa gminy sprawdziła całą działkę: awaria odczytu krajowego nie podważa wyniku, ale awaria innego źródła już tak.
  assert.equal((await add({ plans: [], incomplete: true }, {})).incomplete, false);
  assert.equal(await add({ plans: [], incomplete: true, detailsFailed: true }, {}), null);
  assert.equal(await add({ plans: [], incomplete: true }, { registry: { data: [] } }), null, "bez usługi gminy wynik pozostaje niepełny");
  const draft = await add({ plans: [], incomplete: true }, { ru: [ruAct("Projekt testowy", square(1000, 2000, 100))] });
  assert.equal(draft.incomplete, false);
  const project = document.createElement("div");
  renderMpzp(document, project, draft);
  assert.match(project.textContent, /Projekt testowy.*Sprawdzone źródła nie wskazały obowiązującego planu miejscowego na działce/);
});

const none = { zones: [], plan: null };
const report = async (settings, { nationalDown = false } = {}) => {
  const special = server(settings);
  const parcel = await collectReportParcel({ selection: { parcel: { id: "998877_2.0001.1" }, countyName: "testowy", communeName: "Testowa", region: { name: "Testowo" }, geometry: { type: "Polygon", coordinates: [square(10, 50, 1)] }, egib: { area: "0,1 ha" } }, signal: new AbortController().signal,
    loadProjection: async () => ([x, y]) => [x * 100, y * 100], readPog: async () => ({ adopted: none, pending: none, draft: none, draftZones: [], incomplete: false }),
    fetchImpl: async url => {
      if (url.includes("KrajowaIntegracja")) return nationalDown ? new Response(null, { status: 503 }) : new Response("brak wyniku dla wskazanego obszaru");
      if (url.includes("usluga=przegladania")) return Response.json({ data: [] });
      if (url.includes("mpzp-gmina")) return Response.json({ exists: false, plans: [] });
      if (url.includes("/dzinfo")) return Response.json({ mpzp: null });
      if (url.includes("wms-mpzp")) return Response.json({ type: "FeatureCollection", features: [] });
      return special(url);
    } });
  return { text: Object.fromEntries(parcel.fields)["Zagospodarowanie (MPZP)"], notices: parcel.notices.join(" "), missing: parcel.missing };
};

test("raport pokazuje plan, którego nie ma w punkcie, i pisze o całej działce", async () => {
  const found = await report({ local: [act("Plan na skraju", square(1000, 5000, 18, 100), { number: "V/31/2003" })] }, { nationalDown: true });
  assert.equal(found.text, "Plan na skraju · uchwała V/31/2003 · prawnie wiążący lub realizowany · obowiązuje od 2020-01-02 · ok. 18% działki\nPozostała część (ok. 82% działki): źródło gminy nie wskazuje planu miejscowego");
  assert.deepEqual(found.missing, []);
  const empty = await report({});
  assert.equal(empty.text, "Sprawdzone źródła nie wskazały planu miejscowego na działce");
  assert.deepEqual(empty.missing, []);
  const draft = await report({ ru: [ruAct("Projekt testowy", square(1000, 5000, 100))] });
  assert.equal(draft.text, "Sprawdzone źródła nie wskazały obowiązującego planu miejscowego na działce\nPROJEKT – nie obowiązuje: Projekt testowy · wersja danych od 2026-02-24 · cała działka");
  const national = await report({ ru: [ruAct("Projekt testowy", square(1000, 5000, 100))] }, { nationalDown: true });
  assert.deepEqual([national.text, national.missing], [draft.text, []], "usługa gminy sprawdziła całą działkę");
  assert.deepEqual((await report({ registry: { data: [] } }, { nationalDown: true })).missing, ["mpzp"]);
  assert.equal((await report({ registry: 503, ru: [ruAct("Projekt testowy", square(1000, 5000, 100))] }, { nationalDown: true })).text,
    "Nie udało się sprawdzić, czy na działce obowiązuje plan miejscowy\nPROJEKT – nie obowiązuje: Projekt testowy · wersja danych od 2026-02-24 · cała działka");
  const down = await report({ local: 429 });
  assert.equal(down.text, "");
  assert.match(down.notices, /Część informacji o planie miejscowym jest niedostępna/);
  assert.deepEqual(down.missing, ["mpzp"]);
});
