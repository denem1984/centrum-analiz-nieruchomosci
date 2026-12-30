import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { readCspMode } from "./hosting-policy.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { buildMapClickFeatureInfoUrl } from "../app/js/modules/dzialki/egib-layers.js";
import { buildParcelUrl } from "../app/js/modules/dzialki/search.js";
import { buildDzinfoUrl, buildMpzpInfoUrl, buildPlanningGetMapUrl } from "../app/js/modules/dzialki/planning-services.js";
import { capabilitiesUrl, communeQuery, registeredMapUrl, registryUrl } from "../app/js/modules/dzialki/mpzp-municipal.js";
import { planningSmokeFixture } from "./planning-smoke-fixtures.mjs";

const cspMode = readCspMode(process.argv.slice(2));
const [headed, browserFlag, browserArg, flag, customTask] = process.argv.slice(2).filter(value => !["--csp-report-only", "--csp-enforce"].includes(value));
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserArg && (!flag || flag === "--task" && customTask),
  'Użycie: node scripts/combined-report-smoke.mjs --headed --browser "ścieżka do Edge" [--task nazwa] [--csp-report-only|--csp-enforce]');
const task = customTask ?? "m9c-report";
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const artifacts = resolve(".local-results", "combined-report-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet scenariusza"); } finally { await budget.close(); }
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer({ cspMode });
server.listen(0, "127.0.0.1");
await once(server, "listening");
let origin = "http://127.0.0.1:" + server.address().port;
let fixedHostServer;
const errors = [];
const external = [];
const fixtureParcel = "286201_1.0001.12/3";
const fixturePoint = { lat: 53.7745, lng: 20.4781 };
const endpoint = (value) => {
  const url = new URL(value);
  return url.origin + url.pathname;
};
const parcelFixtures = new Map([
  [endpoint(buildMapClickFeatureInfoUrl(fixturePoint)), ["text/xml",
    '<FeatureInfoResponse><Attribute Name="Identyfikator działki">' + fixtureParcel + '</Attribute></FeatureInfoResponse>']],
  [endpoint(buildParcelUrl("286201_1.0001", "12/3")), ["text/plain",
    "0\n" + fixtureParcel + "|286201_1|12/3|Olsztyn|Olsztyn|Obręb testowy|POLYGON((20.4778 53.7742,20.4784 53.7742,20.4784 53.7747,20.4778 53.7747,20.4778 53.7742))"]],
  [endpoint(buildMpzpInfoUrl(fixturePoint, "286201")), ["application/json", '{"plans":[{"tytul":"Plan testowy"}]}']],
  [endpoint(buildDzinfoUrl(fixtureParcel)), ["application/json", "{}"]],
]);
const fixtureHits = [];
const commune = "286201";
const municipalWms = "https://wms-gminny.example/plan";
const bbox = [2270000, 7130000, 2270001, 7130001];
const nationalTile = buildPlanningGetMapUrl("mpzp", bbox, 1);
const caps = `<WMT_MS_Capabilities><Layer><Name>pow</Name><SRS>EPSG:3857</SRS></Layer></WMT_MS_Capabilities>`;
const municipalTile = registeredMapUrl({ endpoint: municipalWms, layers: ["pow"], crs: "EPSG:3857" }, nationalTile, bbox);
let mockMunicipalWms = false;

function municipalFixture(url) {
  if (url.href === nationalTile) return ["text/plain", "Brak rysunku krajowego", 503];
  if (url.href === communeQuery({ xmin: bbox[0], ymin: bbox[1], xmax: bbox[2], ymax: bbox[3] }, 3857)) {
    return ["application/json", JSON.stringify({ features: [{ attributes: { teryt: commune + "1" } }] })];
  }
  if (url.href === registryUrl(commune)) {
    return ["application/json", JSON.stringify({ data: [{ teryt: commune, zbior: "MPZP", uslugi: { przegladania: [municipalWms] } }] })];
  }
  if (url.href === capabilitiesUrl(commune, municipalWms)) return ["text/xml", caps];
  if (url.href === capabilitiesUrl(commune)) return ["text/plain", "Brak zapasowego WMS", 404];
  if (url.href === municipalTile) return ["image/png", Buffer.from(planningSmokeFixture(municipalTile).body, "base64")];
  return null;
}
// Rejestr Urbanistyczny i katalog usług odpowiadają w próbie brakiem danych.
const unavailable = url => url.hostname === "rejestr-urbanistyczny.gov.pl"
  || url.hostname === "integracja.gugik.gov.pl" && url.pathname.startsWith("/eziudp/");
let mockParcelReport = false;
let mockReportTiles = false;
let reportTileCount = 0;
const htmlFixture = '<strong data-audit-marker="tekst">Żółć & opis</strong>';
const fixtureSource = cspMode ? (await readFile(new URL("../app/js/modules/rcn/demo.js", import.meta.url), "utf8"))
  .replace('const street = index % 2 ? "ul. Przykładowa" : "ul. Testowa";', "const street = " + JSON.stringify(htmlFixture) + ";") : "";
const xlsx = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
let browser;
let page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const id = (name) => document.getElementById("start-" + name);
      const parcelPdf = (name) => document.getElementById("dzialki-pdf-" + name);
      const rcn = (name) => document.querySelector("[data-rcn]")?.shadowRoot?.getElementById(name);
      const part = (scope, name) => document.querySelector("[data-" + scope + "]")?.querySelector('[data-part="' + name + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const block = (scope) => document.querySelector('[data-report-section="' + scope + '"]');
      const change = (element, value, event = "change") => {
        element.value = value;
        element.dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${expression});
    })()`, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function check(expression) {
  for (let attempt = 0; attempt < 130; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(60);
  }
  await screenshot("blad");
  throw new Error(expression + " · " + await evaluate(
    "[document.getElementById('module-view')?.innerText.slice(0,420), parcelPdf('status')?.textContent].filter(Boolean).join(' · ')",
  ));
}

async function download(pattern) {
  // Raport z działką czeka na ponowny odczyt źródeł, które w próbie nie odpowiadają.
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const name = (await readdir(output)).find((file) => pattern.test(file));
    const bytes = name && await readFile(join(output, name)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (bytes?.length) return bytes;
    await delay(80);
  }
  throw new Error("Nie pobrano pliku " + pattern);
}

async function pdf(pattern) {
  const bytes = await download(pattern);
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.subarray(-30).includes(Buffer.from("%%EOF")));
}

async function rcnSearch() {
  await evaluate("go('rcn')");
  await check("rcn('city')?.value === 'Olsztyn' && rcn('status').textContent.includes('Wybrano moduł: Lokale')");
  // Dane przykładowe sięgają 12 miesięcy wstecz, więc przy krótszym okresie ich liczba zależy od dnia miesiąca.
  await evaluate("rcn('last24').click(), rcn('searchBtn').click()");
  await check("rcn('status').textContent.includes('Transakcje: 12 · w statystykach: 11')");
}

// Strony ostatniego PDF jako tekst, z polami oddzielonymi znakiem |.
const pdfPages = async () => (await evaluate("window.auditPdf")).map(page => page.join("|").replace(/[\u00a0\u202f]/g, " "));

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") {
      const url = new URL(params.request.url);
      const local = url.origin === origin;
      if (mockReportTiles && url.hostname === "tile.openstreetmap.org" &&
          /^\/\d+\/\d+\/\d+\.png$/.test(url.pathname) && params.request.method === "GET") {
        reportTileCount++;
        const tile = planningSmokeFixture(nationalTile);
        void page.command("Fetch.fulfillRequest", {
          requestId: params.requestId, responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "image/png" }, { name: "Access-Control-Allow-Origin", value: origin }],
          body: tile.body,
        }).catch(error => errors.push(error.message));
        return;
      }
      const fixture = !local && params.request.method === "GET" && (mockMunicipalWms
        ? municipalFixture(url) : mockParcelReport && (parcelFixtures.get(endpoint(url)) ?? (unavailable(url) && ["text/plain", "Brak danych", 404])));
      if (fixture) {
        if (mockMunicipalWms || !unavailable(url)) fixtureHits.push(endpoint(url));
        const [type, body, status = 200] = fixture;
        void page.command("Fetch.fulfillRequest", {
          requestId: params.requestId,
          responseCode: status,
          responseHeaders: [
            { name: "Content-Type", value: type },
            { name: "Access-Control-Allow-Origin", value: origin },
          ],
          body: Buffer.from(body).toString("base64"),
        }).catch((error) => errors.push(error.message));
        return;
      }
      if (cspMode && local && url.pathname === "/js/modules/rcn/demo.js") {
        void page.command("Fetch.fulfillRequest", {
          requestId: params.requestId, responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "text/javascript; charset=utf-8" }],
          body: Buffer.from(fixtureSource).toString("base64"),
        }).catch(error => errors.push(error.message));
        return;
      }
      if (!local) external.push(url.hostname + url.pathname);
      void page.command(local ? "Fetch.continueRequest" : "Fetch.failRequest", {
        requestId: params.requestId, ...(!local && { errorReason: "BlockedByClient" }),
      }).catch((error) => errors.push(error.message));
    }
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
    let library = window.jspdf;
    Object.defineProperty(window, "jspdf", {
      configurable: true,
      set(value) { library = value; },
      get: () => !library?.jsPDF ? library : { jsPDF: function (options) {
        const doc = new library.jsPDF(options), write = doc.text, pages = [];
        window.auditPdf = pages;
        doc.text = (...args) => {
          const index = doc.getCurrentPageInfo().pageNumber - 1;
          while (pages.length <= index) pages.push([]);
          pages[index].push([args[0]].flat().join(" "));
          return write.apply(doc, args);
        };
        return doc;
      } },
    });
  })()` });
  if (cspMode) await page.command("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.auditPolicyViolations = [];
    document.addEventListener("securitypolicyviolation", event => window.auditPolicyViolations.push({
      directive: event.effectiveDirective, blocked: event.blockedURI, disposition: event.disposition,
    }));
  ` });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: output });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/?start=demo#/raport" });
  await check("document.querySelector('[data-combined-report] a')?.hash === '#/start' && !document.getElementById('combined-download')");
  await evaluate("go('start')");
  await check("id('submit') && !id('submit').disabled");
  await evaluate("change(id('mode'), 'parcel'), id('extra').click(), change(id('parcel-id'), '286201_1.0001.12/3', 'input'), change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465')");
  await check("!id('submit').disabled");
  await evaluate("id('form').requestSubmit()");
  await check("location.hash.includes('ctx=') && id('map-caption').textContent.includes('Obrys działki')");
  await check("id('climate-result')?.textContent.includes('Powodzie · 1/5')");
  assert.deepEqual(await evaluate("Array.from(id('climate-result').children, row => row.textContent).slice(1, 3)"),
    ["Powodzie · 1/5", "Podtopienia · 2/5"]);
  assert.doesNotMatch(await evaluate("id('climate-result').textContent"), /spełnia|próg|do sprawdzenia/i);
  await evaluate(`(() => {
    id("energy").open = true;
    for (const [field, value] of Object.entries({
      scope: "unit", number: "SCHE/TEST/1", address: "Przykładowo, ul. Fikcyjna 1", unitNumber: "2A",
      issued: "2024-02-01", validUntil: "2034-02-01", eu: "20,5", ek: "30", ep: "45,25", oze: "0", co2: "0,00456",
    })) change(id("energy-" + field), value);
    id("energy-form").requestSubmit();
    id("verification").scrollIntoView();
    return true;
  })()`);
  await check("id('energy-saved').textContent.includes('SCHE/TEST/1') && id('energy-co2').value === '0,00456'");
  await screenshot("start-weryfikacja");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await screenshot("start-weryfikacja-mobile");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaluate("go('raport')");
  await check("document.querySelectorAll('[data-report-section]').length === 1 && block('verification')");
  assert.match(await evaluate("block('verification').textContent"), /RCP 8.5.*Podtopienia.*2\/5.*SCHE\/TEST\/1.*EU 20,5.*0,00456/);
  assert.doesNotMatch(await evaluate("block('verification').textContent"), /spełnia|próg|do sprawdzenia/i);
  const combinedFile = /^raport_zbiorczy_2862011\.pdf$/;
  await evaluate("document.getElementById('combined-download').click()");
  await pdf(combinedFile);
  const initialPdf = (await readdir(output)).find(file => combinedFile.test(file));
  await rename(join(output, initialPdf), join(output, "raport-tylko-weryfikacja.pdf"));
  await evaluate("go('dzialki')");
  await check("document.getElementById('dzialki-parcel-report')?.dataset.egibState === 'demo'");
  await rcnSearch();
  await evaluate("change(rcn('subject_area'), '60', 'input'), change(rcn('subject_value'), '540000', 'input')");
  const tableHeader = await evaluate("getComputedStyle(rcn('resultsTable').querySelector('thead th')).backgroundColor");
  assert.equal(tableHeader, "rgb(243, 245, 248)");
  if (cspMode) {
    await check(`rcn('resultsTable').textContent.includes(${JSON.stringify(htmlFixture)})`);
    assert.ok(await evaluate("!rcn('resultsTable').querySelector('[data-audit-marker]')"));
    assert.ok(await evaluate("!rcn('streetsTable').querySelector('[data-audit-marker]')"));
    await evaluate("rcn('resultsTable').querySelector('.result-row').click()");
    await check(`rcn('map').querySelector('.leaflet-popup-content')?.textContent.includes(${JSON.stringify(htmlFixture)})`);
    assert.ok(await evaluate("!rcn('map').querySelector('.leaflet-popup-content [data-audit-marker]')"));
  }
  assert.ok(await evaluate("rcn('includeOffers').disabled"));
  await evaluate("rcn('pdfBtn').click()");
  const onlyRcn = xlsx.CFB.read(await download(/^raport_rcn\.docx$/), { type: "buffer" });
  assert.doesNotMatch(new TextDecoder().decode(xlsx.CFB.find(onlyRcn, "/word/document.xml").content), /Analiza cen ofertowych/);
  await evaluate("rcn('resultsTable').querySelector('.exclude-row').click()");
  await evaluate("go('oferty')");
  await check("part('oferty','submit') && !part('oferty','submit').disabled");
  await evaluate("part('oferty','form').requestSubmit()");
  await check("part('oferty','status').textContent.includes('Znaleziono')");
  await evaluate("go('raport')");
  await check("!block('oferty')");
  await evaluate("go('oferty')");
  await check("part('oferty','offers').children.length === 5");
  await evaluate("part('oferty','offers').querySelector('input[type=checkbox]').click()");
  // Wartość i powierzchnia wpisane wcześniej w RCN.
  assert.deepEqual(await evaluate("['area','myPrice','myArea'].map(name => part('oferty',name).value)"), ["60", "540000", "60"]);
  await check("!part('oferty','export').disabled");
  await evaluate("part('oferty','export').click()");
  const workbook = xlsx.read(await download(/^wybrane_oferty_Olsztyn_\d{4}-\d{2}-\d{2}\.xlsx$/), { type: "buffer" });
  const selectedOffers = xlsx.utils.sheet_to_json(workbook.Sheets["Wybrane oferty"]);
  assert.equal(selectedOffers.length, 1);
  assert.equal(typeof selectedOffers[0]["Cena"], "number");
  await evaluate("go('rcn')");
  await check("rcn('resultsTable')?.querySelectorAll('.result-row').length === 12 && rcn('resultsTable').querySelector('.exclude-row').checked");
  await check("rcn('map').clientWidth > 0 && rcn('priceChart').width > 0");
  await evaluate("rcn('resultsTable').querySelector('.exclude-row').click()");
  await check("!rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('5 ofert')");
  await screenshot("rcn-zachowane-wyniki");
  await evaluate("rcn('includeOffers').click(), rcn('pdfBtn').click()");
  const word = xlsx.CFB.read(await download(/^raport_rcn_z_ofertami\.docx$/), { type: "buffer" });
  const documentXml = new TextDecoder().decode(xlsx.CFB.find(word, "/word/document.xml").content);
  assert.match(documentXml, /Kondygnacja przykładowego lokalu.*Analiza cen ofertowych/s);
  assert.doesNotMatch(documentXml, /Gemini|Ostrzeżenie|z ograniczonym promieniem|Sprawdź, czy wyniki/);
  await evaluate(`(() => {
    for (const row of [1, 2, 3]) rcn("resultsTable").querySelectorAll(".result-row")[row].querySelector(".pair-row").click();
    const fields = label => rcn("pairsTable").querySelectorAll('[aria-label="' + label + '"]');
    for (let i = 0; i < 4; i += 1) {
      change(fields("Waga cechy w procentach")[i], "25", "input");
      change(fields("Ocena mojej nieruchomości")[i], "2", "input");
      for (const number of [1, 2, 3]) change(fields("Ocena transakcji " + number)[i], String(number), "input");
    }
    return true;
  })()`);
  await evaluate("go('oferty')");
  await check("part('oferty','offers')?.children.length === 5 && part('oferty','selected').children.length === 1 && !part('oferty','export').disabled");
  await evaluate("go('podobne')");
  await check("part('podobne','example') && !part('podobne','example').disabled");
  await evaluate("part('podobne','example').click()");
  await check("!part('podobne','example').disabled && !document.querySelector('[data-podobne] .similar-distance').textContent.endsWith('—')");
  assert.ok(await evaluate("Array.from(document.querySelectorAll('[data-podobne] [data-field=number]')).some(input => input.value === '8/1')"));
  await evaluate("go('gminy')");
  await check("part('gminy','target')?.value === 'Olsztyn' && !part('gminy','filters').disabled");
  await evaluate("part('gminy','form').requestSubmit()");
  await check("part('gminy','ranking').children.length === 20");
  const national = await evaluate("part('gminy','count').textContent.replace(/[^0-9]/g, '')");
  assert.equal(national, "2478");
  await evaluate("change(part('gminy','scope'), 'voivodeship'), change(part('gminy','profile'), 'domy')");
  await check("part('gminy','activeProfile').textContent.includes('Domy jednorodzinne')");
  assert.ok(Number(await evaluate("part('gminy','count').textContent.replace(/[^0-9]/g, '')")) < Number(national));
  await evaluate("change(part('gminy','profile'), 'lokale')");
  await check("part('gminy','activeProfile').textContent.includes('Lokale mieszkalne')");
  await evaluate("change(part('gminy','scope'), 'country'), change(part('gminy','profile'), 'dzialki')");
  await check("part('gminy','ranking').firstElementChild?.textContent.includes('Nowy Sącz')");
  await evaluate("part('gminy','ranking').querySelector('input[type=checkbox]').click(), part('gminy','compare').click()");
  await check("!part('gminy','export').disabled");
  await evaluate("part('gminy','export').click()");
  await pdf(/^porownanie-gmin-2862011\.pdf$/);
  await evaluate("go('podobne')");
  await check("document.querySelectorAll('[data-podobne] .similar-distance').length === 3 && [...document.querySelectorAll('[data-podobne] .similar-distance')].every(item => !item.textContent.endsWith('—'))");
  await evaluate("go('gminy')");
  await check("part('gminy','ranking')?.children.length === 20 && !part('gminy','comparison').hidden && !part('gminy','export').disabled");
  await evaluate("go('dzialki')");
  await check("document.getElementById('dzialki-parcel-report')?.dataset.egibState === 'demo'");
  await evaluate("go('raport')");
  await check("document.querySelectorAll('[data-report-section]').length === 6 && !document.querySelector('[data-report-state=missing]')");
  assert.match(await evaluate("block('dzialki').textContent"), /Dane niepełne.*286201_1\.0001\.12\/3/);
  assert.match(await evaluate("block('rcn').textContent"), /Transakcje w analizie\s*11.*Mediana transakcyjna/);
  assert.match(await evaluate("block('oferty').textContent"), /Wybrane oferty\s*1.*Mediana ofertowa.*Odchylenie od średniej/);
  assert.match(await evaluate("block('rcn').textContent"), /Średnia cena transakcji.*Średnia powierzchnia.*Odchylenie od średniej.*Porównanie parami.*Średnia cena po poprawkach.*Mapa adresów/);
  assert.doesNotMatch(await evaluate("block('rcn').textContent"), /Stawki w statystykach|Tylko potwierdzone|n=\d/);
  assert.match(await evaluate("block('podobne').textContent"), /porównawcze\s*3/);
  assert.match(await evaluate("block('gminy').textContent"), /GUS Bank Danych Lokalnych.*Nowy Sącz/);
  assert.equal(await evaluate("document.querySelectorAll('.combined-facts').length"), 9);
  assert.ok(await evaluate("block('oferty').querySelectorAll('progress').length > 0 && block('gminy').querySelectorAll('progress').length === 3"));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.combined-report .dashboard-empty')).display"), "none");
  await screenshot("raport-desktop");
  mockReportTiles = true;
  await evaluate(`(async () => {
    const { combinedReport } = await import("/js/location/combined-report.js");
    const { contextStore } = await import("/js/context.js");
    const location = contextStore.get();
    const section = combinedReport.read(location).sections.find(({ id }) => id === "rcn");
    combinedReport.save(location, "rcn", { ...section, map: { ...section.map, demo: false } });
  })()`);
  await evaluate("document.getElementById('combined-download').click()");
  await pdf(combinedFile);
  assert.ok(reportTileCount > 0 && reportTileCount <= 12, "Nie pobrano ograniczonej liczby kafelków do mapy PDF.");
  const marketPages = await pdfPages();
  assert.match(marketPages.join("|"), /Weryfikacja nieruchomości\|.*\|Analiza RCN\|.*\|Porównanie parami\|.*\|Analiza cen ofertowych\|.*\|Rozkład nieruchomości podobnych\|.*\|Podobieństwo gmin\|/);
  assert.ok(marketPages.some(content => /\|Cecha\|Waga\|.*\|Lokalizacja\|.*\|Powierzchnia\|.*\|Standard\|.*\|Kondygnacja\|/.test(content)),
    "Tabela cech w porównaniu parami jest podzielona między strony.");
  mockReportTiles = false;
  await rename(join(output, (await readdir(output)).find(file => combinedFile.test(file))), join(output, "raport-rynku.pdf"));
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.command("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await evaluate("document.getElementById('combined-location-title').scrollIntoView()");
  await screenshot("raport-mobile");
  const hash = await evaluate("location.hash");
  await evaluate("document.getElementById('clear-location').click()");
  await check("location.hash === '#/raport' && !document.getElementById('combined-download')");
  await evaluate("location.hash = " + JSON.stringify(hash));
  await check("document.querySelectorAll('[data-report-section]').length === 1 && block('verification')");
  assert.match(await evaluate("block('verification').textContent"), /Świadectwo energetyczne.*nie sprawdzono/);
  await evaluate("go('oferty')");
  await check("part('oferty','results')?.hidden && part('oferty','offers').children.length === 0");
  await evaluate("go('rcn')");
  await check("rcn('status')?.textContent.includes('Wybrano moduł: Lokale') && !rcn('resultsTable').querySelector('.result-row') && rcn('includeOffers').disabled");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaluate("go('start')");
  await check("id('submit') && !id('submit').disabled");
  await evaluate("change(id('mode'), 'address'), change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465')");
  await check("Array.from(id('street').options).some(x => x.value === '38564')");
  await evaluate("change(id('street'), '38564'), change(id('house'), '1', 'input'), id('form').requestSubmit()");
  await check("!id('unit-number').closest('div').hidden && id('map-caption').textContent.includes('Punkt adresowy')");
  const buildingHash = await evaluate("location.hash");
  await evaluate("change(id('unit-number'), '12B'), id('verification').scrollIntoView()");
  assert.equal(await evaluate("location.hash"), buildingHash);
  assert.equal(await evaluate("id('energy-unitNumber').value"), "12B");
  await evaluate(`(() => {
    id("energy").open = true;
    for (const [field, value] of Object.entries({
      scope: "unit", number: "SCHE/TEST/LOKAL", issued: "2024-02-01", validUntil: "2034-02-01", ep: "45,25",
    })) change(id("energy-" + field), value);
    id("energy-form").requestSubmit();
    return true;
  })()`);
  await check("id('energy-saved').textContent.includes('SCHE/TEST/LOKAL')");
  await screenshot("start-numer-lokalu");
  await evaluate("go('dzialki')");
  await check("parcelPdf('add-map') && !parcelPdf('add-map').disabled");
  await delay(350);
  assert.equal(await evaluate("document.querySelectorAll('.dzialki-selected-parcel').length"), 0, "Obrys działki z poprzedniej lokalizacji nie znika.");
  await evaluate("parcelPdf('add-map').click()");
  await check("parcelPdf('snapshots').textContent.includes('Widok 1')");
  assert.equal(await evaluate("parcelPdf('include-unit').checked"), false);
  assert.match(await evaluate("parcelPdf('unit-address').textContent"), / 1 · lokal 12B$/);
  mockParcelReport = true;
  await evaluate(`(() => {
    const map = document.querySelector(".dzialki-map");
    const rect = map.getBoundingClientRect();
    return map.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true, cancelable: true, button: 2,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
    }));
  })()`);
  await check("!document.getElementById('dzialki-map-menu').hidden");
  await evaluate("document.getElementById('dzialki-menu-add-parcel').click()");
  await check("parcelPdf('parcels').textContent.includes('286201_1.0001.12/3')");
  assert.deepEqual(fixtureHits.sort(), [...parcelFixtures.keys()].sort());
  assert.equal(await evaluate("parcelPdf('include-unit').checked"), true);
  await evaluate("go('raport')");
  await check("block('dzialki').textContent.includes('Pełny raport Analizy działki')");
  await evaluate("document.getElementById('combined-download').click()");
  await pdf(combinedFile);
  await rename(join(output, (await readdir(output)).find(file => combinedFile.test(file))), join(output, "raport-z-dzialka-lokal.pdf"));
  const parcelText = (await pdfPages()).join("|");
  assert.match(parcelText, /\|Powiat\|Olsztyn\|Gmina\|Olsztyn\|Obręb\|Obręb testowy\|Numer działki\|12\/3\|/);
  assert.match(parcelText, /\|Adres\|[^|]* 1 · lokal 12B\|/);
  assert.equal(parcelText.split("SCHE/TEST/LOKAL").length, 2, "Świadectwo energetyczne jest w raporcie zbiorczym raz.");
  assert.equal(parcelText.split("|Powodzie").length, 2, "Dane Klimady są w raporcie zbiorczym raz.");
  await evaluate("go('dzialki')");
  await check("parcelPdf('snapshots').textContent.includes('Widok 1')");
  const parcelFile = /^raport-nieruchomosc-\d{4}-\d{2}-\d{2}\.pdf$/;
  for (const include of [true, false]) {
    assert.equal(await evaluate("parcelPdf('include-unit').checked"), include);
    if (include) {
      await evaluate("parcelPdf('include-unit').scrollIntoView({ block: 'center' })");
      await screenshot("dzialki-dane-lokalu");
    }
    await evaluate("parcelPdf('save').click()");
    await pdf(parcelFile);
    const name = (await readdir(output)).find(file => parcelFile.test(file));
    await rename(join(output, name), join(output, include ? "dzialka-z-lokalem.pdf" : "dzialka-bez-lokalu.pdf"));
    assert.equal((await pdfPages()).join("|").includes("SCHE/TEST/LOKAL"), include);
    await check("parcelPdf('status').textContent.includes('PDF gotowy')");
    if (include) await evaluate("parcelPdf('include-unit').click()");
  }
  mockParcelReport = false;
  await evaluate("go('start')");
  await check("id('unit-number').value === '12B' && id('energy-saved').textContent.includes('SCHE/TEST/LOKAL')");
  await evaluate("go('narzedzia')");
  await check("document.getElementById('tools-pin') !== null");
  if (cspMode) {
    const violations = await evaluate("window.auditPolicyViolations");
    await writeFile(join(output, "csp-violations.json"), JSON.stringify(violations, null, 2));
    assert.deepEqual(violations, []);
  }
  if (cspMode === "enforce") {
    mockMunicipalWms = true;
    const runTile = `(async () => {
      const { installMpzpTileFallback } = await import("/js/modules/dzialki/mpzp-tiles.js");
      const layer = { options: { tileSize: 1 }, on() {}, getTileUrl: () => ${JSON.stringify(nationalTile)} };
      installMpzpTileFallback(layer, { document, fetchImpl: fetch });
      return new Promise(resolve => layer.createTile({ z: 15 }, (error, tile) =>
        resolve({ source: tile.dataset.mpzpSource, state: tile.dataset.tileState, error: Boolean(error) })));
    })()`;
    const dynamicHost = await evaluate(runTile);
    assert.deepEqual(dynamicHost, { source: "WMS gminny", state: "loaded", error: false }, JSON.stringify({ fixtureHits, external }));
    assert.ok(fixtureHits.includes(municipalWms), "Nie użyto WMS znalezionego w katalogu.");
    assert.deepEqual(await evaluate("window.auditPolicyViolations"), []);

    fixedHostServer = createStaticServer({ cspMode, municipalHttps: false });
    fixedHostServer.listen(0, "127.0.0.1");
    await once(fixedHostServer, "listening");
    origin = "http://127.0.0.1:" + fixedHostServer.address().port;
    await page.command("Page.navigate", { url: origin + "/?start=demo#/raport" });
    await check("document.querySelector('[data-combined-report]')");
    const fixedHosts = await evaluate(runTile);
    assert.deepEqual(fixedHosts, { source: "", state: "error", error: true });
    await check("window.auditPolicyViolations.some(event => event.directive === 'connect-src' && event.blocked.includes('wms-gminny.example'))");
    const strictViolations = await evaluate("window.auditPolicyViolations");
    await writeFile(join(output, "wms-csp.json"), JSON.stringify({ dynamicHost, fixedHosts, strictViolations }, null, 2));
  }
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log("PASS wspólna lokalizacja, eksporty XLSX, DOCX i PDF z lokalem lub bez, zachowanie wyników oraz reset. " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  fixedHostServer?.close();
  server.close();
}
