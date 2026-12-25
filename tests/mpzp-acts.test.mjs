import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { actNumber, buildPlanActsUrl, parsePlanActs } from "../app/js/modules/dzialki/mpzp-acts.js";
import { addParcelPlans, loadParcelMpzp, mergeParcelPlans, parcelPlanLines } from "../app/js/modules/dzialki/mpzp-parcel.js";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { createParcelPdf } from "../app/js/modules/dzialki/report-pdf.js";
import { createCombinedPdf } from "../app/js/modules/raport/pdf.js";
import { isAllowedPlanningRequest } from "../scripts/planning-allowlist.mjs";

const SPACE = "PL.ZIPPZP.1/998877-MPZP", ID = "PL.ZIPPZP.1_998877-MPZP_";
const square = (e, n, width, height = width) => [[e, n], [e + width, n], [e + width, n + height], [e, n + height], [e, n]];
const plan = (id, title, ring, status = "legalForce") => '<wfs:member><app-mpzp:AktPlanowaniaPrzestrzennego gml:id="' + ID + id + '"><app-mpzp:tytul>' + title + "</app-mpzp:tytul>"
  + '<app-mpzp:status xlink:href="http://example.org/ProcessStepGeneralValue/' + status + '" xlink:title="x"/><gml:posList>' + ring.map(([e, n]) => n + " " + e).join(" ") + "</gml:posList>"
  + '<app-mpzp:dokumentPrzystepujacy xlink:href="https://example.org/app/DokumentFormalny/' + SPACE + '/przystapienie"/>'
  + '<app-mpzp:dokumentUchwalajacy xlink:href="https://example.org/app/DokumentFormalny/' + SPACE + "/" + id + '_uch"/></app-mpzp:AktPlanowaniaPrzestrzennego></wfs:member>';
const act = (id, title, links, identifier = "") => '<wfs:member><app-mpzp:DokumentFormalny gml:id="' + ID + id + '"><app-mpzp:tytul>' + title + "</app-mpzp:tytul><app-mpzp:numerIdentyfikacyjny>" + identifier + "</app-mpzp:numerIdentyfikacyjny>"
  + links.map(link => "<app-mpzp:lacze>" + link + "</app-mpzp:lacze>").join("") + "</app-mpzp:DokumentFormalny></wfs:member>";
const collection = items => '<wfs:FeatureCollection numberMatched="' + items.length + '" numberReturned="' + items.length + '">' + items.join("") + "</wfs:FeatureCollection>";
// Działka 100 × 100 m; stopnie równają się tu metrom.
const geometry = { type: "Polygon", coordinates: [square(1000, 2000, 100)] };
const request = ({ plans, acts, calls = [] }) => ({ geometry, parcelId: "998877_2.0001.1", signal: new AbortController().signal, retryDelay: 0, loadProjection: async () => point => point,
  fetchImpl: async url => {
    calls.push(url);
    if (url.includes("/eziudp/")) return Response.json({ data: [] });
    const answer = url.includes("DokumentFormalny") ? acts : plans;
    return typeof answer === "number" ? new Response(null, { status: answer }) : new Response(collection(answer));
  } });
const point = { lng: 1010, lat: 2050 };

test("numer uchwały pochodzi tylko z początku jej tytułu", () => {
  assert.deepEqual(["UCHWAŁA NR XXXV/33/2017 RADY MIASTA TESTOWO z dnia 30 marca 2017 r.", "Uchwała Nr XV / 321 / 2003\nRady", "Uchwała nr XXIV/151/2016. Rada", "Uchwała XII.64.2003 z dnia", "Uchwała nr 31/V/2003",
    "UCHWAŁA RADY GMINY w sprawie zmiany uchwały nr V/31/2003", "Miejscowy plan osiedla", "Uchwała z dnia 1.02.2001 r."].map(title => actNumber(title)),
  ["XXXV/33/2017", "XV/321/2003", "XXIV/151/2016", "XII.64.2003", "31/V/2003", undefined, undefined, undefined]);
  assert.equal(actNumber("Miejscowy plan osiedla", "XVI/143/03"), "XVI/143/03");
  assert.equal(actNumber("Miejscowy plan osiedla", "Dz. Urz. z 2005 r. Nr 51, poz. 534"), undefined);
});

test("dokument z Rejestru ma bezpieczny link, a zapytanie obejmuje tylko znane identyfikatory", () => {
  const acts = parsePlanActs(collection([act("a_uch", "Uchwała nr I/2/2020", ["http://example.org/a", "https://example.org/b?x=1&amp;y=2", "https://dziennik.example.org/legalact/1"]),
    act("b_uch", "Plan", ["http://example.org/a"]), act("c_uch", "Plan", ["https://example.org/b?x=1&amp;y=2"])]));
  assert.deepEqual([...acts], [[ID + "a_uch", { nr: "I/2/2020", href: "https://dziennik.example.org/legalact/1" }], [ID + "b_uch", { nr: undefined, href: undefined }],
    [ID + "c_uch", { nr: undefined, href: "https://example.org/b?x=1&y=2" }]]);
  assert.throws(() => parsePlanActs("<html></html>"));
  const url = buildPlanActsUrl([ID + "Uchwała_1", ID + "b"]);
  assert.equal(isAllowedPlanningRequest(url, "GET"), true);
  assert.equal(isAllowedPlanningRequest(url + "&X=1", "GET"), false);
  for (const ids of [[], ["inny"], [ID + "a,b"], Array(11).fill(ID + "a")]) assert.throws(() => buildPlanActsUrl(ids));
});

test("plan z Rejestru dostaje uchwałę, a plany o tym samym tytule pozostają osobne", async () => {
  const calls = [], settings = { calls, plans: [plan("P1", "Plan miasta Testowo", square(1000, 2000, 60, 100)), plan("P2", "Plan miasta Testowo", square(1060, 2000, 40, 100)), plan("P3", "Projekt", square(1000, 2000, 100), "elaboration")],
    acts: [act("P1_uch", "Uchwała nr I/2/2020", ["https://example.org/1"]), act("P2_uch", "Uchwała nr III/4/2021", ["https://example.org/2"])] };
  const areas = await loadParcelMpzp({ ...request(settings), point });
  assert.deepEqual(areas.plans.map(item => [item.etap ? "projekt" : "plan", item.akt?.nr, item.akt?.href, Math.round(item.udzial * 100)]),
    [["plan", "I/2/2020", "https://example.org/1", 60], ["plan", "III/4/2021", "https://example.org/2", 40], ["projekt", undefined, undefined, 100]]);
  const asked = calls.filter(url => url.includes("DokumentFormalny"));
  assert.equal(asked.length, 1, "jedno zapytanie o wszystkie uchwały");
  assert.ok(!asked[0].includes("P3_uch"), "projekt nie ma jeszcze uchwały");
  const known = [{ tytul: "PLAN MIASTA TESTOWO", ruId: ID + "P2", obowiazujeOd: "2021-05-01" }];
  assert.deepEqual(parcelPlanLines({ ...mergeParcelPlans(known, areas), rest: 0 }).filter(line => !line.startsWith("PROJEKT")), ["Plan miasta Testowo · uchwała I/2/2020 · x · ok. 60% działki", "Treść uchwały I/2/2020",
    "Plan miasta Testowo · uchwała III/4/2021 · x · obowiązuje od 2021-05-01 · ok. 40% działki", "Treść uchwały III/4/2021"]);
  const down = await loadParcelMpzp({ ...request({ ...settings, acts: 503 }), point });
  assert.deepEqual([down.failed, down.plans.map(item => item.akt)], [areas.failed, [undefined, undefined, undefined]], "awaria dokumentów nie zmienia wyniku");
});

test("numer i dokument gminy mają pierwszeństwo przed Rejestrem", () => {
  const areas = { plans: [{ tytul: "Plan A", udzial: 1, atPoint: true, akt: { nr: "I/2/2020", href: "https://example.org/1", opis: "Treść uchwały I/2/2020" } }] };
  const lines = known => parcelPlanLines({ ...mergeParcelPlans([known], areas), rest: 0 });
  assert.deepEqual(lines({ tytul: "Osiedle", uchwala: "2/I/2020", data: "2020-01-02", zone: "1MN" }),
    ["Plan A · uchwała 2/I/2020 · z dnia 2020-01-02 · cała działka · W punkcie: 1MN", "Treść uchwały I/2/2020"], "ten sam numer łączy wpisy mimo innego tytułu");
  assert.deepEqual(lines({ tytul: "Osiedle", uchwala: "I/2/2020", inneStrefy: ["2U"], innaCzesc: true, punkty: 3, punktow: 5 }),
    ["Plan A · uchwała I/2/2020 · cała działka · w innej części działki: 2U", "Treść uchwały I/2/2020"], "plan z innego punktu działki też jest tym samym wpisem");
  assert.equal(parcelPlanLines({ ...mergeParcelPlans([{ tytul: "Plan A", uchwala: "V/6/2013" }], { plans: [{ ...areas.plans[0], akt: { href: "https://example.org/1", opis: "Treść uchwały" } }] }), rest: 0 })[1], "Treść uchwały V/6/2013");
  assert.deepEqual(lines({ tytul: "Plan A", uchwala: "IX/9/1999" }), ["Plan A · uchwała IX/9/1999 · cała działka"], "sprzeczna uchwała nie jest dopisywana");
});

test("okienko dopisuje numer i link, ale nie powtarza dokumentu gminy", async () => {
  const settings = { plans: [plan("P1", "Plan A", square(1000, 2000, 100))], acts: [act("P1_uch", "Uchwała nr I/2/2020", ["https://example.org/1"])] };
  const show = async links => {
    const { document } = createFakeDom(), root = document.createElement("div"), known = { point, plans: [{ tytul: "PLAN A", ruId: ID + "P1", links }] };
    renderMpzp(document, root, known);
    renderMpzp(document, root, await addParcelPlans(known, request(settings)));
    return [root.textContent, [...root.querySelectorAll("a")].map(item => item.href)];
  };
  const [text, links] = await show([{ label: "Rejestr Urbanistyczny", href: "https://example.org/ru" }]);
  assert.match(text, /MPZP: Plan A.*Uchwała: I\/2\/2020.*Udział: cała działka.*Otwórz uchwałę/);
  assert.deepEqual(links.sort(), ["https://example.org/1", "https://example.org/ru"]);
  const [own, ownLinks] = await show([{ label: "Uchwała", href: "https://example.org/gmina" }]);
  assert.match(own, /Uchwała: I\/2\/2020/);
  assert.deepEqual(ownLinks, ["https://example.org/gmina"]);
});

test("wiersz z treścią uchwały jest klikalny w obu raportach PDF", async () => {
  const { jsPDF } = createRequire(import.meta.url)("../app/vendor/dzialki/pdf/jspdf.umd.min.js");
  const font = (await readFile(new URL("../app/vendor/dzialki/pdf/NotoSans-Regular.ttf", import.meta.url))).toString("base64");
  const name = "Treść uchwały I/2/2020";
  const parcel = { id: "998877_2.0001.1", fields: [["Zagospodarowanie (MPZP)", "Plan A · uchwała I/2/2020\n" + name]], links: { [name]: "https://example.org/1" } };
  const location = { voivodeship: { name: "Testowe" }, powiat: { name: "testowy" }, gmina: { name: "Testowa", terc7: "9988772" } };
  for (const create of [Pdf => createParcelPdf(Pdf, font, [parcel], []),
    Pdf => createCombinedPdf(Pdf, font, { location, sections: [{ id: "dzialki", appendix: { parcels: [parcel], snapshots: [] } }] })]) {
    const links = [], texts = [];
    create(function (options) {
      const doc = new jsPDF(options), { link, text } = doc;
      doc.text = (...args) => { texts.push([String(args[0]), args[1], args[2]]); return text.apply(doc, args); };
      doc.link = (...args) => { links.push(args); return link.apply(doc, args); };
      return doc;
    });
    assert.equal(links.length, 1);
    const [x, y, width, height, { url }] = links[0], [, textX, textY] = texts.find(([line]) => line === name);
    assert.equal(url, "https://example.org/1");
    assert.ok(x === textX && width > 20 && width < 80 && Math.abs(textY - y) < height);
  }
});
