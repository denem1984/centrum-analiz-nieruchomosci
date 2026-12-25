import test from "node:test";
import assert from "node:assert/strict";
import { buildRuActsUrl, isCancelled, parseRuActs, ruAct } from "../app/js/modules/dzialki/pog-acts.js";
import { pogDetails, withAct } from "../app/js/modules/dzialki/planning-pog.js";
import { buildCityPogUrl, buildIgeomapPogUrl, CITY_POG, loadPogReport, municipalPogInfo, parseCityPog, parseIgeomapPog, pogReport } from "../app/js/modules/dzialki/pog-info.js";
import { emapaTileRequest } from "../app/js/modules/dzialki/planning-projection.js";
import { renderAdoptedPog } from "../app/js/modules/dzialki/planning-popup.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const signal = new AbortController().signal;
const empty = { zones: [], plan: null };
const today = "2026-12-22";
const popupText = data => {
  const { document } = createFakeDom();
  renderAdoptedPog(document, document.body, data);
  return document.body.textContent;
};

const document = (inner, title) => "<app-pog:DokumentFormalny gml:id=\"a\"><app-pog:tytul>" + title + "</app-pog:tytul>" + inner + "</app-pog:DokumentFormalny>";
const collection = (...items) => '<wfs:FeatureCollection numberMatched="' + items.length + '" numberReturned="' + items.length + '">' + items.join("") + "</wfs:FeatureCollection>";
const dates = (published, effective) => '<gco:Date>' + published + '</gco:Date><x codeListValue="publication"/><app-pog:dataWejsciaWZycie>' + effective + "</app-pog:dataWejsciaWZycie>";

const PLAN = "PL.ZIPPZP.10_998877-POG_2POG_20260924T081834";
const target = (relation, plan) => '<app-pog:' + relation + ' xlink:href="https://example.org/app/AktPlanowaniaPrzestrzennego/PL.ZIPPZP.10/998877-POG/' + plan + '"/>';
const created = date => "<gco:Date>" + date + '</gco:Date><x codeListValue="creation"/>';

test("z dokumentów Rejestru wybierana jest uchwała o planie, nie o przystąpieniu do prac", () => {
  const xml = collection(document(dates("2026-05-07", "2026-05-22") + "<app-pog:lacze>https://example.org/?a=1&amp;b=2</app-pog:lacze>", "w sprawie uchwalenia planu"),
    document(dates("2026-06-01", "2026-06-16"), "w sprawie przestapienia do sporządzenia planu"));
  assert.deepEqual(parseRuActs(xml), { wejscieWZycie: "2026-05-22", dataPublikacji: "2026-05-07", legalUrl: "https://example.org/?a=1&b=2" });
  assert.match(parseRuActs(collection(document(dates("2026-08-25", "2027-09-09"), "uchwała"))).uwagaDaty, /pomyłkę/);
  assert.equal(parseRuActs(collection()), null);
  assert.throws(() => parseRuActs("<ows:ExceptionReport/>"));
  assert.match(decodeURIComponent(buildRuActsUrl("PL.ZIPPZP.10_998877-POG_1POG_20260101")), /<fes:Literal>PL\.ZIPPZP\.10\/998877-POG<\/fes:Literal>/);
  assert.equal(buildRuActsUrl("<zły>"), null);
});

test("uchwała oznaczona relacją daje numer i datę także bez daty wejścia w życie", () => {
  const xml = collection(document(created("2026-08-18") + target("uchwala", "2POG"), "UCHWAŁA NR XL/590/26\nRADY MIEJSKIEJ w sprawie planu ogólnego"),
    document(created("2025-01-18") + target("uchwala", "1POG"), "UCHWAŁA NR I/1/25 w sprawie planu ogólnego"));
  assert.deepEqual(parseRuActs(xml, PLAN), { dataUchwaly: "2026-08-18", nrUchwaly: "XL/590/26" });
});

test("nieważność z Rejestru dotyczy tylko planu, który wskazuje dokument", () => {
  const ruling = (plan, title = "Rozstrzygnięcie nadzorcze stwierdzające nieważność uchwały") => collection(document(
    "<app-pog:lacze>https://rejestr.example.org/plik</app-pog:lacze><app-pog:lacze>https://e-dziennik.example.org/legalact/2026/1</app-pog:lacze>" + target("uniewaznia", plan), title));
  const found = parseRuActs(ruling("2POG/20260924T081834"), PLAN).uniewaznienie;
  assert.deepEqual(found, { tytul: "Rozstrzygnięcie nadzorcze stwierdzające nieważność uchwały", legalUrl: "https://e-dziennik.example.org/legalact/2026/1" });
  assert.equal(isCancelled({ uniewaznienie: found }), true);
  assert.equal(parseRuActs(ruling("1POG/20250101T000000"), PLAN), null, "stare rozstrzygnięcie nie obciąża nowego planu");
  assert.equal(parseRuActs(ruling("12POG"), PLAN), null);
  const part = parseRuActs(ruling("2POG", "Rozstrzygnięcie stwierdzające nieważność w części"), PLAN);
  assert.equal(isCancelled(part), false);
});

test("rozstrzygnięcie z kolejnej porcji dokumentów nie ginie, a brak kompletu jest błędem", async () => {
  const page = (items, matched) => new Response(collection(...items).replace(/numberMatched="\d+"/, 'numberMatched="' + matched + '"'));
  const ruling = document(target("uniewaznia", "2POG"), "Rozstrzygnięcie stwierdzające nieważność uchwały w całości");
  const act = await ruAct(PLAN, { signal, fetchImpl: async url => page([url.includes("STARTINDEX=1") ? ruling : document(target("uchwala", "2POG"), "Uchwała nr I/2")], 2) });
  assert.equal(act.uniewaznienie.zakres, "całość");
  await assert.rejects(ruAct(PLAN, { signal, fetchImpl: async url => page(url.includes("STARTINDEX") ? [] : [ruling], 5) }));
});

test("plan z Rejestru dostaje datę i nieważność na żywo, a brak odpowiedzi oznacza wynik niepełny", async () => {
  const plan = { tytul: "PLAN OGÓLNY TESTOWA", id: PLAN, wersjaOd: "02.04.2026" }, zones = [{ oznaczenie: "1SJ" }];
  const xml = collection(document(dates("2026-04-10", "2026-04-25") + target("uchwala", "2POG"), "Uchwała nr I/2/2026 w sprawie planu"),
    document(target("uniewaznia", "2POG"), "Rozstrzygnięcie nadzorcze nr 1 stwierdzające nieważność uchwały w całości"));
  const read = (layerId, body) => withAct({ plan, zones, infill: ["3OUZ"] }, layerId, { signal, today, fetchImpl: async () => new Response(body, body === null ? { status: 503 } : {}) });
  const cancelled = await read("pogAdopted", xml);
  assert.equal(cancelled.plan.wejscieWZycie, "2026-04-25");
  const report = pogReport({ adopted: cancelled, pending: empty, draft: empty, draftZones: [], incomplete: false }).text;
  assert.match(report, /^UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI: [\s\S]*nieważność uchwały o planie ogólnym w całości: Rozstrzygnięcie nadzorcze nr 1/);
  assert.match(popupText(cancelled), /^Uwaga: stwierdzono nieważność[\s\S]*strefa: 1SJ/, "stwierdzona nieważność zostaje na samej górze");
  const valid = await read("pogPending", collection(document(dates("2026-04-10", "2026-04-25") + target("uchwala", "2POG"), "Uchwała nr I/2/2026")));
  assert.match(valid.plan.uwagaStatusu, /już wszedł w życie/);
  assert.match(popupText(valid), /^POG – strefa: 1SJ[\s\S]*Obszar uzupełnienia zabudowy: 3OUZ[\s\S]*Wejście w życie: 2026-04-25[\s\S]*już wszedł w życie[\s\S]*sprawdź w dzienniku urzędowym\.$/);
  assert.equal((await read("pogAdopted", null)).incomplete, true);
  assert.equal((await read("pogDraftRu", xml)).plan.uniewaznienie, undefined);
});

const row = (name, value) => "<tr><th>" + name + "</th><td>" + value + "</td></tr>";
const municipalHtml = status => "<h2>Akt planowania przestrzennego</h2><table>" + row("Tytuł", "Plan ogólny Testowa") + row("Status", status) + row("Uchwała", "I/2/26")
  + row("Data wejścia w życie", "2026-09-12") + row("Link Dz.Urz.", "<a href='x'>https://example.org/akt</a>") + "</table><h3>Strefa planistyczna</h3><table>"
  + row("Oznaczenie", "3SP") + row("Nazwa", "strefa gospodarcza") + row("Maks. wysokość zabudowy", "16m") + "</table><h4>Obszar uzupełnienia zabudowy</h4><table>"
  + row("Nazwa", "") + row("Oznaczenie", "10OUZ") + "</table>";

test("usługa gminy iGeoMap daje strefę, obszar uzupełnienia i datę wejścia w życie", () => {
  const data = parseIgeomapPog(municipalHtml("prawnie wiążący lub realizowany"));
  assert.equal(data.plan.wejscieWZycie, "2026-09-12");
  assert.equal(data.plan.legalUrl, "https://example.org/akt");
  assert.equal(data.zones[0].maksWysokoscZabudowy, "16m");
  assert.deepEqual(data.infill, ["10OUZ"]);
  assert.deepEqual(parseIgeomapPog(""), { plan: null, zones: [], infill: [] });
  assert.throws(() => parseIgeomapPog("<ServiceExceptionReport/>"));
  assert.match(buildIgeomapPogUrl("998877", [500000, 600000]), /^https:\/\/pog\.igeomap\.pl\/cgi-bin\/pog\/998877\?.*BBOX=499990\.00%2C599990\.00/);
  assert.throws(() => buildIgeomapPogUrl("../x", [1, 2]), TypeError);
  assert.match(emapaTileRequest("998877", { x: 4476, y: 2668, z: 13 }, ([x, y]) => [x * 1000, y * 1000], { igeomap: true }).url, /^https:\/\/pog\.igeomap\.pl\//);
});

test("usługi Wrocławia i Gdyni dają strefę mimo różnych nazw pól", () => {
  const field = text => "<FeatureInfoResponse><FIELDS " + text + "></FIELDS></FeatureInfoResponse>";
  const big = parseCityPog(field('OZNACZENIE="2SW" NAZWA="strefa &amp; test" STATUS="prawnie wiążący lub realizowany" MAKSYMALNAWYSOKOSCZABUDOWY="25" MINIMALNYUDZIALPOWIERZCHNIBIOLOGICZNIECZYNNEJ="Null"'), "Wrocław");
  assert.deepEqual(big.zones.map(z => [z.oznaczenie, z.nazwa, z.maksWysokoscZabudowy, z.minUdzialPowierzchniBiologicznieCzynnej]), [["2SW", "strefa & test", "25 m", undefined]]);
  assert.equal(big.plan.tytul, "Plan ogólny – Wrocław");
  const act = parseCityPog("<FeatureInfoResponse><FIELDS OZNACZENIE=\"2SW\" STATUS=\"prawnie wiążący lub realizowany\"></FIELDS><FIELDS TYTUL=\"Plan miasta\"></FIELDS></FeatureInfoResponse>", "Wrocław");
  assert.deepEqual([act.plan.tytul, act.plan.status], ["Plan miasta", "prawnie wiążący lub realizowany"]);
  assert.deepEqual(parseCityPog(field('oznaczenie="4OUZ"')).infill, ["4OUZ"]);
  assert.equal(parseCityPog(field('oznaczenie="1OSD" nazwa="Obszar standardów"')).zones.length, 0);
  assert.throws(() => parseCityPog("<ServiceExceptionReport/>"));
  assert.match(buildCityPogUrl(CITY_POG["226201"], { lat: 54.5, lng: 18.5 }), /^https:\/\/geo\.bppmg\.pl\/.*CRS=EPSG%3A4326&BBOX=54\.49995000%2C18\.49995000/);
});

const registry = listed => Response.json({ data: listed ? [{ teryt: "998877_2", zbior: "Zbiór danych przestrzennych dla planu ogólnego gminy (POG)",
  uslugi: { przegladania: ["WMS=https://pog.igeomap.pl/cgi-bin/pog/998877"] } }] : [] });
const network = ({ ru = [], igeomap, acts = collection(), draft = "" }) => async url => {
  const { host, pathname, searchParams } = new URL(url);
  if (host === "integracja.gugik.gov.pl") return registry(igeomap !== undefined);
  if (host === "pog.igeomap.pl") return new Response(igeomap);
  if (host === "mapy.geoportal.gov.pl") return new Response(draft);
  if (host === "rejestr-urbanistyczny.gov.pl") return ru === null ? new Response(null, { status: 504 })
    : pathname.includes("wfs") ? new Response(acts)
      : Response.json({ type: "FeatureCollection", features: ru.filter(item => searchParams.get("LAYERS").includes(item.layer)) });
  throw new Error("Nieoczekiwany adres " + url);
};
const load = sources => loadPogReport({ lat: 52, lng: 19 }, "998877_1.0001.1", { signal, fetchImpl: network(sources),
  loadProjection: async () => () => [500000, 500000], DOMParser: null });

test("raport oddziela plan uchwalony od projektu", async () => {
  const plan = (layer, title) => ({ layer, properties: { Tytuł: title, Status: "x", Identyfikator: PLAN } });
  const zone = (layer, symbol) => ({ layer, properties: { Oznaczenie: symbol, Nazwa: "STREFA TESTOWA" } });
  const { text, notices } = pogReport(await load({ ru: [plan("PrawnieWiazacyLubRealizowany", "Plan A"), zone("PrawnieWiazacyLubRealizowany", "1SJ"),
    zone("PrawnieWiazacyLubRealizowany", "7OUZ"), plan("WOpracowaniu", "Plan B"), zone("WOpracowaniu", "2SU")],
    acts: collection(document(dates("2026-01-02", "2026-01-17"), "Uchwała nr I/1")) }));
  const [adopted, draft] = text.split("PROJEKT – nie obowiązuje");
  assert.match(adopted, /^UCHWALONY: Plan A[\s\S]*Wejście w życie: 2026-01-17[\s\S]*Strefa 1SJ[\s\S]*uzupełnienia zabudowy: 7OUZ/);
  assert.match(draft, /Plan B[\s\S]*Strefa 2SU/);
  assert.doesNotMatch(draft, /2026-01-17/);
  assert.match(notices.join(), /^Strefy planu ogólnego odczytano tylko w jednym punkcie działki/, "bez granicy działki");
});

test("gdy Rejestr nie odpowiada, raport korzysta z usługi gminy ze spisu państwowego", async () => {
  const municipal = pogReport(await load({ ru: null, igeomap: municipalHtml("prawnie wiążący lub realizowany") }));
  assert.match(municipal.text, /Wejście w życie: 2026-09-12[\s\S]*Strefa 3SP – strefa gospodarcza/);
  assert.match(municipal.notices.join(), /Część informacji/, "pozostałych statusów nie udało się sprawdzić");
  const none = pogReport(await load({}));
  assert.equal(none.text, "");
  assert.match(none.notices.join(), /Nie oznacza to, że gmina go nie ma/);
  const onlyDraft = pogReport(await load({ ru: [{ layer: "WOpracowaniu", properties: { Oznaczenie: "2SU", Nazwa: "STREFA TESTOWA" } }] }));
  assert.match(onlyDraft.text, /^PROJEKT/);
  assert.match(onlyDraft.notices.join(), /Gmina mogła już uchwalić plan/);
  let drafts = 0;
  const down = network({ ru: null });
  const unchecked = pogReport(await loadPogReport({ lat: 52, lng: 19 }, "998877_1.0001.1", { signal, DOMParser: class {}, loadProjection: async () => () => [500000, 500000],
    fetchImpl: async url => { drafts += url.includes("mapy.geoportal") ? 1 : 0; return down(url); } }));
  assert.equal(unchecked.text, "");
  assert.equal(drafts, 0, "bez sprawdzonego planu uchwalonego raport nie pokazuje samego projektu");
  assert.match(unchecked.notices.join(), /Nie udało się sprawdzić, czy gmina ma uchwalony plan/);
  const future = pogReport(await load({ igeomap: municipalHtml("w trakcie przyjmowania").replace("2026-09-12", "2099-01-01") }));
  assert.match(future.text, /^UCHWALONY – jeszcze nie obowiązuje: [\s\S]*2099-01-01/);
});

test("ten sam plan z dwóch źródeł jest w raporcie jednym wpisem, a różnice zostają widoczne", () => {
  const zones = [{ oznaczenie: "1SJ", nazwa: "STREFA TESTOWA", udzial: 1, maksWysokoscZabudowy: "9 m" }];
  const shared = { zones, infill: [{ oznaczenie: "2OUZ", udzial: 1 }], wholeParcel: true, wholeInfill: true };
  const local = { ...shared, source: "Usługa gminy (iGeoMap)", plan: { tytul: "Plan ogólny gminy Testowa", dataUchwaly: "2026-11-30", wejscieWZycie: "2026-12-29" } };
  const national = { ...shared, source: "Rejestr Urbanistyczny", plan: { tytul: "PLAN OGÓLNY GMINY TESTOWA", nrUchwaly: "I/2/26", wersjaOd: "19.11.2026" } };
  const text = (adopted, pending, day = "2026-12-24", draft = empty) => pogReport({ adopted, pending, draft, draftZones: [], incomplete: false }, day).text;
  const one = text(local, national);
  assert.match(one, /^UCHWALONY – jeszcze nie obowiązuje: Plan ogólny gminy Testowa · uchwała I\/2\/26 · z dnia 2026-11-30\nWejście w życie: 2026-12-29\nStrefa 1SJ/);
  assert.match(one, /Źródło: Usługa gminy \(iGeoMap\), Rejestr Urbanistyczny$/);
  assert.equal(one.match(/Strefa 1SJ/g).length, 1);
  assert.doesNotMatch(one, /źródła jej nie podały|W TRAKCIE/);
  assert.match(text(local, national, "2026-12-29"), /^UCHWALONY: /, "od dnia wejścia w życie plan obowiązuje");
  assert.match(text({ ...national, source: "A" }, { ...local, source: "B" }), /Wejście w życie: 2026-12-29[\s\S]*Źródło: A, B$/, "kolejność źródeł nie ma znaczenia");
  assert.match(text(local, national, "2026-12-24", { ...national, plan: { tytul: "Plan ogólny gminy Testowa" } }), /\n\nPROJEKT – nie obowiązuje: /, "projekt zostaje osobno");
  const different = [
    { ...national, zones: [{ ...zones[0], maksWysokoscZabudowy: "12 m" }] },
    { ...national, zones: [{ ...zones[0], udzial: 0.6 }] },
    { ...national, infill: [] },
    { ...national, wholeParcel: false },
    { ...national, plan: { ...national.plan, tytul: "Zmiana planu ogólnego gminy Testowa" } },
    { ...national, plan: { ...national.plan, wejscieWZycie: "2026-12-30" } },
    { ...national, plan: { ...national.plan, uniewaznienie: { zakres: "część", tytul: "Rozstrzygnięcie" } } },
  ];
  for (const pending of different) assert.equal(text(local, pending).split("\n\n").length, 2);
});

test("projekt taki sam jak plan uchwalony jest w raporcie jednym zdaniem", () => {
  const zones = [{ oznaczenie: "1SW", nazwa: "strefa testowa", udzial: 1, maksWysokoscZabudowy: "18 m" }];
  const whole = { zones, infill: [], wholeParcel: true, wholeInfill: true };
  const adopted = { ...whole, source: "Usługa miasta – Testowa", plan: { tytul: "Plan ogólny miasta Testowa" } };
  const draft = { ...whole, zones: [{ ...zones[0], nazwa: "STREFA TESTOWA" }], source: "Rejestr Urbanistyczny", plan: { tytul: "PLAN OGÓLNY GMINY TESTOWA" } };
  const text = (project, plan = adopted, pending = empty) => pogReport({ adopted: plan, pending, draft: project, draftZones: [], incomplete: false }, today).text;
  assert.match(text(draft), /Źródło: Usługa miasta – Testowa\nRejestr Urbanistyczny nadal oznacza ten plan jako projekt\.$/);
  assert.equal(text(draft).match(/Strefa 1SW/g).length, 1);
  const separate = [
    [{ ...draft, zones: [{ ...zones[0], maksWysokoscZabudowy: "12 m" }] }],
    [{ ...draft, zones: [{ ...zones[0], udzial: 0.6 }] }],
    [{ ...draft, wholeParcel: false }],
    [{ ...draft, plan: { tytul: "Zmiana planu ogólnego gminy Testowa" } }],
    [{ ...draft, source: adopted.source }],
    [draft, adopted, { ...whole, source: draft.source, plan: { tytul: "Inny plan" } }],
    [draft, { ...adopted, plan: { ...adopted.plan, uniewaznienie: { zakres: "całość", tytul: "Rozstrzygnięcie" } } }],
    [draft, empty],
  ];
  for (const args of separate) assert.match(text(...args), /PROJEKT – nie obowiązuje: /);
});

test("spis usług jest pytany raz na gminę, a jego awaria nie udaje braku planu", async () => {
  let asked = 0, broken = true;
  const fetchImpl = async () => { asked += 1; return broken ? new Response(null, { status: 503 }) : registry(false); };
  const read = () => municipalPogInfo("998877", { lat: 52, lng: 19 }, { signal, fetchImpl });
  await assert.rejects(read());
  broken = false;
  assert.equal(await read(), undefined);
  assert.equal(await read(), undefined);
  assert.equal(asked, 2);
  await assert.rejects(pogDetails("pogAdopted", { lat: 52, lng: 19 }, { signal, fetchImpl: async () => new Response(null, { status: 504 }), municipal: () => null }));
});
