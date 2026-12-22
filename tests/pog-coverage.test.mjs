import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { actLayer, buildRuActsUrl, parseRuActs, pogActs } from "../app/js/modules/dzialki/pog-acts.js";
import { pogDetails, withAct } from "../app/js/modules/dzialki/planning-pog.js";
import { buildCityPogUrl, buildIgeomapPogUrl, CITY_POG, loadPogReport, parseCityPog, parseIgeomapPog, pogReport } from "../app/js/modules/dzialki/pog-info.js";
import { emapaTileRequest } from "../app/js/modules/dzialki/planning-projection.js";
import { renderAdoptedPog } from "../app/js/modules/dzialki/planning-popup.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const signal = new AbortController().signal;
const act = { tytul: "Plan ogólny – Testowo", nrUchwaly: "I/2/2026", dataUchwaly: "2026-04-01", dataPublikacji: "2026-04-10", wejscieWZycie: "2026-04-25", legalUrl: "https://example.org/akt" };
const empty = { zones: [], plan: null };
const today = "2026-12-22";
const popupText = data => {
  const { document } = createFakeDom();
  renderAdoptedPog(document, document.body, data);
  return document.body.textContent;
};

test("uchwała z datą w przyszłości nie jest pokazana jako plan obowiązujący", async () => {
  const future = { ...act, wejscieWZycie: "2027-02-01" };
  assert.equal(actLayer(act, today), "pogAdopted");
  assert.equal(actLayer(future, today), "pogPending");
  assert.equal((await withAct(empty, "pogAdopted", { act: future, today })).plan, null);
  const pending = await withAct(empty, "pogPending", { act: future, today });
  assert.match(pending.plan.status, /oczekuje na wejście w życie/);
  assert.equal(pending.actOnly, true);
  assert.match(pogReport({ adopted: empty, pending, draft: empty, draftZones: [], incomplete: false }, today).text, /^UCHWALONY – jeszcze nie obowiązuje: [\s\S]*2027-02-01/);
  const same = await withAct({ zones: [], plan: { tytul: "Plan gminy", wejscieWZycie: act.wejscieWZycie, nrUchwaly: undefined } }, "pogAdopted", { act, today });
  assert.deepEqual([same.plan.tytul, same.plan.nrUchwaly], ["Plan gminy", "I/2/2026"]);
  const other = await withAct({ zones: [], plan: { tytul: "Plan gminy", wejscieWZycie: "2026-05-01" } }, "pogAdopted", { act, today });
  assert.equal(other.plan.nrUchwaly, undefined, "inna data to inna uchwała");
  assert.equal((await withAct(empty, "pogDraftRu", { act, today })).plan, null, "projekt nie dostaje danych uchwały");
});

test("data z uchwały uzupełnia plan z Rejestru, a opóźniony status jest wyjaśniony", async () => {
  const plan = { tytul: "PLAN OGÓLNY TESTOWA", id: "PL.ZIPPZP.1_998877-POG_1POG_2026", wersjaOd: "02.04.2026" };
  const result = await withAct({ plan, zones: [{ oznaczenie: "1SJ" }], infill: ["3OUZ"] }, "pogPending", { act, today });
  assert.equal(result.plan.tytul, plan.tytul);
  assert.equal(result.plan.wejscieWZycie, "2026-04-25");
  assert.match(result.plan.uwagaStatusu, /już wszedł w życie/);
  const text = popupText(result);
  assert.match(text, /Wejście w życie: 2026-04-25/);
  assert.match(text, /Obszar uzupełnienia zabudowy: 3OUZ/);
});

test("nieważność całej uchwały i jej części są rozróżnione", async () => {
  const cancelled = zakres => ({ ...act, uniewaznienie: { tytul: "Rozstrzygnięcie nadzorcze nr 1", zakres, legalUrl: "https://example.org/r" } });
  const whole = await withAct(empty, "pogAdopted", { act: cancelled("całość"), today });
  assert.equal(whole.plan.status, "Stwierdzono nieważność uchwały");
  assert.match(popupText(whole), /nieważność uchwały o planie ogólnym w całości/);
  assert.equal(actLayer({ ...cancelled("część"), wejscieWZycie: "2027-01-01" }, today), "pogPending");
  const report = pogReport({ adopted: whole, pending: empty, draft: empty, draftZones: [], incomplete: false });
  assert.match(report.text, /^UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI/);
  assert.doesNotMatch(report.text, /^UCHWALONY:/m);
  assert.match(report.text, /^Wejście w życie wg uchwały: /m);
  assert.match(report.text, /Strefy nie podano, bo unieważniono całą uchwałę/);
  assert.match(popupText(whole), /Strefy nie podano, bo unieważniono całą uchwałę/);
});

const document = (inner, title) => "<app-pog:DokumentFormalny gml:id=\"a\"><app-pog:tytul>" + title + "</app-pog:tytul>" + inner + "</app-pog:DokumentFormalny>";
const collection = (...items) => "<wfs:FeatureCollection>" + items.join("") + "</wfs:FeatureCollection>";
const dates = (published, effective) => '<gco:Date>' + published + '</gco:Date><x codeListValue="publication"/><app-pog:dataWejsciaWZycie>' + effective + "</app-pog:dataWejsciaWZycie>";

test("z dokumentów Rejestru wybierana jest uchwała o planie, nie o przystąpieniu do prac", () => {
  const xml = collection(document(dates("2026-05-07", "2026-05-22") + "<app-pog:lacze>https://example.org/?a=1&amp;b=2</app-pog:lacze>", "w sprawie uchwalenia planu"),
    document(dates("2026-06-01", "2026-06-16"), "w sprawie przestapienia do sporządzenia planu"),
    document(dates("2026-07-01", "2026-07-02") + '<app-pog:uniewaznia xlink:href="x"/>', "Rozstrzygnięcie"));
  assert.deepEqual(parseRuActs(xml), { wejscieWZycie: "2026-05-22", dataPublikacji: "2026-05-07", legalUrl: "https://example.org/?a=1&b=2" });
  assert.match(parseRuActs(collection(document(dates("2026-08-25", "2027-09-09"), "uchwała"))).uwagaDaty, /pomyłkę/);
  assert.equal(parseRuActs(collection()), null);
  assert.throws(() => parseRuActs("<ows:ExceptionReport/>"));
  assert.match(decodeURIComponent(buildRuActsUrl("PL.ZIPPZP.10_998877-POG_1POG_20260101")), /<fes:Literal>PL\.ZIPPZP\.10\/998877-POG<\/fes:Literal>/);
  assert.equal(buildRuActsUrl("<zły>"), null);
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

const network = ({ ru = [], igeomap, acts = {}, draft = "" }) => async url => {
  const { host, pathname, searchParams } = new URL(url);
  if (pathname.includes("/data/pog/")) return Response.json({ gminy: { "998877": acts } });
  if (host === "pog.igeomap.pl") return new Response(igeomap);
  if (host === "mapy.geoportal.gov.pl") return new Response(draft);
  if (host === "rejestr-urbanistyczny.gov.pl") return ru === null ? new Response(null, { status: 504 })
    : Response.json({ type: "FeatureCollection", features: ru.filter(item => searchParams.get("LAYERS").includes(item.layer)) });
  throw new Error("Nieoczekiwany adres " + url);
};
const load = (sources, extra) => loadPogReport({ lat: 52, lng: 19 }, "998877_1.0001.1", { signal, fetchImpl: network(sources),
  loadProjection: async () => () => [500000, 500000], readSnapshot: async () => null, DOMParser: null, ...extra });

test("raport oddziela plan uchwalony od projektu", async () => {
  const plan = (layer, title) => ({ layer, properties: { Tytuł: title, Status: "x", Identyfikator: "zły" } });
  const zone = (layer, symbol) => ({ layer, properties: { Oznaczenie: symbol, Nazwa: "STREFA TESTOWA" } });
  const { text, notices } = pogReport(await load({ ru: [plan("PrawnieWiazacyLubRealizowany", "Plan A"), zone("PrawnieWiazacyLubRealizowany", "1SJ"),
    zone("PrawnieWiazacyLubRealizowany", "7OUZ"), plan("WOpracowaniu", "Plan B"), zone("WOpracowaniu", "2SU")],
    acts: { t: "Plan", nr: "I/1", p: "2026-01-02", w: "2026-01-17" } }));
  const [adopted, draft] = text.split("PROJEKT – nie obowiązuje");
  assert.match(adopted, /^UCHWALONY: Plan A[\s\S]*Wejście w życie: 2026-01-17[\s\S]*Strefa 1SJ[\s\S]*uzupełnienia zabudowy: 7OUZ/);
  assert.match(draft, /Plan B[\s\S]*Strefa 2SU/);
  assert.doesNotMatch(draft, /2026-01-17/);
  assert.deepEqual(notices, []);
});

test("gdy Rejestr nie odpowiada, raport korzysta z usługi gminy, a sama uchwała nie udaje strefy", async () => {
  const municipal = pogReport(await load({ ru: null, igeomap: municipalHtml("prawnie wiążący lub realizowany"), acts: { g: 1 } }));
  assert.match(municipal.text, /Strefa 3SP – strefa gospodarcza/);
  assert.match(municipal.notices.join(), /Część informacji/, "pozostałych statusów nie udało się sprawdzić");
  const only = pogReport(await load({ acts: { t: "Plan ogólny – Testowo", nr: "I/1", d: "2026-01-01", p: "2026-01-02", w: "2026-01-17" } }));
  assert.match(only.text, /^UCHWALONY[\s\S]*Strefa dla tego punktu nie jest dostępna/);
  const none = pogReport(await load({}));
  assert.equal(none.text, "");
  assert.match(none.notices.join(), /Nie oznacza to, że gmina go nie ma/);
});

test("popup pokazuje uchwałę także przy awarii Rejestru, ale oznacza wynik jako niepełny", async () => {
  const options = { signal, fetchImpl: async () => new Response(null, { status: 504 }), municipal: () => null, snapshot: () => null };
  const result = await pogDetails("pogAdopted", { lat: 52, lng: 19 }, { ...options, acts: () => act });
  assert.equal(result.incomplete, true);
  assert.equal(result.plan.nrUchwaly, "I/2/2026");
  await assert.rejects(pogDetails("pogAdopted", { lat: 52, lng: 19 }, { ...options, acts: () => null }));
});

test("wykaz uchwał ma poprawne kody, daty i oficjalne adresy", async () => {
  const folder = new URL("../app/data/pog/", import.meta.url);
  const names = (await readdir(folder)).filter(name => /^uchwaly-\d\d\.json$/.test(name));
  assert.equal(names.length, 16);
  for (const name of names) for (const [code, item] of Object.entries(JSON.parse(await readFile(new URL(name, folder), "utf8")).gminy)) {
    assert.match(code, /^\d{6}$/);
    assert.equal(code.slice(0, 2), name.slice(8, 10));
    for (const key of ["d", "p", "w"]) if (item[key]) assert.match(item[key], /^20\d\d-\d\d-\d\d$/, code + key);
    if (item.w && item.p && item.w < item.p) assert.ok(item.uw, code + ": data przed ogłoszeniem bez ostrzeżenia");
    for (const link of [item.l, item.un?.l]) if (link) assert.match(link, /^https:\/\//, code);
    assert.ok(item.nr || item.g === 1, code);
    if (item.un) assert.ok(["całość", "część"].includes(item.un.z), code + ": nieustalony zakres nieważności");
    if (item.un?.z === "całość") assert.ok(!item.s, code + ": kopia stref unieważnionej uchwały");
  }
  const { act: found } = await pogActs("306101", { fetchImpl: async url => new Response(await readFile(new URL(url))) });
  assert.equal(found.wejscieWZycie, "2026-05-22");
});
