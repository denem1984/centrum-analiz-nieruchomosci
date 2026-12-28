import test from "node:test";
import assert from "node:assert/strict";
import { ruPogPoint } from "../app/js/modules/dzialki/pog-point.js";
import { loadPogReport, pogReport } from "../app/js/modules/dzialki/pog-info.js";

// Jeden „stopień” to tu 100 m: działka ma 100 × 100 m, a punkt leży w jej środku.
const square = (e, n, width, height = width) => [[e, n], [e + width, n], [e + width, n + height], [e, n + height], [e, n]];
const geometry = { type: "Polygon", coordinates: [square(10, 20, 1)] };
const point = { lat: 20.5, lng: 10.5 }, signal = new AbortController().signal;
const loadProjection = async () => pair => pair.map(value => value * 100);
const feature = (type, name, id, ring, { status = "legalForce", plan = "998877-POG/1POG", extra = "" } = {}) => `<wfs:member><app-pog:${type} gml:id="PL.ZIPPZP.10_${id}">${extra}`
  + `<app-pog:${type.startsWith("Akt") ? "tytul" : "oznaczenie"}>${name}</app-pog:${type.startsWith("Akt") ? "tytul" : "oznaczenie"}><app-pog:obowiazujeOd>2026-12-14</app-pog:obowiazujeOd>`
  + `<app-pog:status xlink:href="https://example.org/${status}" xlink:title="status testowy"/><gml:posList>${ring.map(([e, n]) => n + " " + e).join(" ")}</gml:posList>`
  + `<app-pog:plan xlink:href="https://example.org/app/PL.ZIPPZP.10/${plan}"/><app-pog:nazwa xlink:href="x" xlink:title="strefa testowa"/></app-pog:${type}></wfs:member>`;
const collection = items => `<wfs:FeatureCollection numberMatched="${items.length}" numberReturned="${items.length}">${items.join("")}</wfs:FeatureCollection>`;
const AREAS = {
  StrefaPlanistyczna: [feature("StrefaPlanistyczna", "1SU", "998877-POG_1POG-1SU_20261214T000000", square(1000, 2000, 60, 100)),
    feature("StrefaPlanistyczna", "2SO", "998877-POG_1POG-2SO_20261214T000000", square(1060, 2000, 40, 100)),
    feature("StrefaPlanistyczna", "9SJ", "998877-POG_1POG-9SJ_20250101T000000", square(1000, 2000, 100), { extra: "<app-pog:koniecWersjiObiektu>2026-01-01</app-pog:koniecWersjiObiektu>" }),
    feature("StrefaPlanistyczna", "8SJ", "998878-POG_1POG-8SJ_20261214T000000", square(1000, 2000, 100), { plan: "998878-POG/1POG" })],
  ObszarUzupelnieniaZabudowy: [feature("ObszarUzupelnieniaZabudowy", "7OUZ", "998877-POG_1POG-7OUZ_20261214T000000", square(1000, 2000, 60, 100))],
  AktPlanowaniaPrzestrzennego: [feature("AktPlanowaniaPrzestrzennego", "Plan ogólny gminy Sąsiedniej", "998878-POG_1POG_20261214T000000", square(1100, 2000, 900)),
    feature("AktPlanowaniaPrzestrzennego", "Plan ogólny gminy Testowo", "998877-POG_1POG_20261214T000000", square(0, 0, 9000))],
};
const pointAnswer = () => Response.json({ type: "FeatureCollection", features: [{ properties: { Oznaczenie: "5SW" } }] });
const never = init => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true }));
function network({ wms = never, broken = [] } = {}) {
  const asked = { wms: 0, aborted: 0, wfs: [] };
  const fetchImpl = async (url, init) => {
    const { host, pathname, searchParams } = new URL(url);
    if (host === "integracja.gugik.gov.pl") return Response.json({ data: [] });
    if (!pathname.includes("wfs")) {
      asked.wms += 1;
      init.signal.addEventListener("abort", () => { asked.aborted += 1; });
      return wms(init);
    }
    const type = searchParams.get("TYPENAMES")?.split(":")[1];
    asked.wfs.push(type ?? "DokumentFormalny");
    return broken.includes(type) ? new Response(null, { status: 503 }) : new Response(collection(AREAS[type] ?? []));
  };
  return { asked, fetchImpl };
}
const read = (net, options) => ruPogPoint("pogAdopted", point, { signal, loadProjection, patience: 10, fetchImpl: net.fetchImpl, ...options });

test("gdy opis punktu milczy, plan pochodzi z granic i serwer nie dostaje kolejnych zbędnych pytań", async () => {
  const net = network(), found = await read(net);
  assert.deepEqual(found.plan, { tytul: "Plan ogólny gminy Testowo", status: "status testowy", wersjaOd: "2026-12-14", id: "PL.ZIPPZP.10_998877-POG_1POG_20261214T000000" });
  assert.deepEqual(found.zones.map(zone => [zone.oznaczenie, zone.nazwa]), [["1SU", "strefa testowa"]], "bez drugiej strefy, starej wersji i planu sąsiada");
  assert.deepEqual([found.infill, found.incomplete], [["7OUZ"], undefined]);
  assert.deepEqual([net.asked.wms, net.asked.aborted], [1, 1], "milczące pytanie jest przerywane");
  assert.equal((await read(net)).zones[0].oznaczenie, "1SU");
  assert.equal(net.asked.wms, 1, "przez kilka minut opis punktu nie jest pytany");
  const draft = await ruPogPoint("pogDraftRu", point, { signal, loadProjection, patience: 10, fetchImpl: network().fetchImpl });
  assert.deepEqual([draft.plan, draft.zones, draft.infill], [null, [], []], "plan obowiązujący nie wygląda jak projekt");
});

test("działający opis punktu wystarcza, a jego błąd od razu uruchamia odczyt z granic", async () => {
  const healthy = network({ wms: pointAnswer });
  assert.equal((await read(healthy)).zones[0].oznaczenie, "5SW");
  assert.deepEqual(healthy.asked.wfs, []);
  const refusing = network({ wms: () => new Response(null, { status: 503 }) });
  assert.equal((await read(refusing, { patience: 60000 })).zones[0].oznaczenie, "1SU");
});

test("awaria obu usług jest błędem, a brak części danych wynikiem niepełnym", async () => {
  const down = network({ wms: () => new Response(null, { status: 503 }), broken: Object.keys(AREAS) });
  await assert.rejects(read(down));
  await assert.rejects(read(down));
  assert.equal(down.asked.wms, 2, "nieudany zapasowy odczyt nie wyłącza opisu punktu");
  const untitled = await read(network({ broken: ["AktPlanowaniaPrzestrzennego", "ObszarUzupelnieniaZabudowy"] }));
  assert.deepEqual([untitled.zones[0].oznaczenie, untitled.plan, untitled.infill, untitled.incomplete], ["1SU", null, undefined, true]);
});

test("zamknięcie okienka przerywa odczyt", async () => {
  const controller = new AbortController(), net = network();
  const job = read(net, { signal: controller.signal, patience: 60000 });
  controller.abort();
  await assert.rejects(job, { name: "AbortError" });
  assert.deepEqual(net.asked.wfs, []);
});

test("raport przy milczącym opisie punktu ma plan, udziały i pyta o każdy rodzaj granic raz", async () => {
  const net = network({ wms: () => new Response(null, { status: 504 }) });
  const { text, notices } = pogReport(await loadPogReport(point, "998877_1.0001.1", { signal, geometry, loadProjection, DOMParser: null, retryDelay: 1, fetchImpl: net.fetchImpl }));
  assert.match(text, /^UCHWALONY: Plan ogólny gminy Testowo\n[\s\S]*Strefa 1SU – strefa testowa · ok\. 60% działki[\s\S]*Strefa 2SO – strefa testowa · ok\. 40% działki[\s\S]*Obszar uzupełnienia zabudowy: 7OUZ \(ok\. 60% działki\)[\s\S]*Źródło: Rejestr Urbanistyczny$/);
  assert.doesNotMatch(text, /PROJEKT|W TRAKCIE/);
  assert.deepEqual(notices, []);
  assert.deepEqual(net.asked.wfs.sort(), ["AktPlanowaniaPrzestrzennego", "DokumentFormalny", "ObszarUzupelnieniaZabudowy", "StrefaPlanistyczna"]);
});
