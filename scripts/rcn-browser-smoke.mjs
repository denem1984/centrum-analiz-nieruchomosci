import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { climateUrl } from "../app/js/location/property-verification.js";
import { ADDRESS_URL } from "../app/js/modules/podobne/client.js";
import { createRcnDemo } from "../app/js/modules/rcn/demo.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, isCanceledFixtureInterception, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { readCspMode } from "./hosting-policy.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const cspMode = readCspMode(process.argv.slice(2));
const args = process.argv.slice(2).filter(value => !["--csp-report-only", "--csp-enforce"].includes(value));
if (args[0] !== "--headed" || args[1] !== "--browser" || !args[2]) {
  throw new Error('Użycie: node scripts/rcn-browser-smoke.mjs --headed --browser "ścieżka do Edge" [--task nazwa] [--csp-report-only|--csp-enforce]');
}
if (args.length > 3 && (args.length !== 5 || args[3] !== "--task")) throw new Error("Nieprawidłowy parametr --task");
const task = args[4] ?? "rcn-port";
const browserPath = chooseBrowserPath({ explicitPath: args[2] });
assert.ok(browserPath, "Brak wskazanego pliku przeglądarki");
const artifacts = resolve(".local-results", "rcn-browser-smoke");
await mkdir(artifacts, { recursive: true });
const runDir = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try {
  assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet tego scenariusza");
} finally {
  await budget.close();
}
const child = spawn(browserPath, buildBrowserLaunchArgs({
  headed: true, profile: join(runDir, "profile"),
}), { stdio: "ignore" });
const server = createStaticServer({ cspMode });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const mock = createRcnDemo();
const xlsx = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
const { CFB: cfb } = xlsx;
const wordMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const wordNs = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const fixture = cfb.utils.cfb_new();
const addWordPart = (path, value) => cfb.utils.cfb_add(fixture, path, Buffer.from(value));
const paragraph = (value) => "<w:p><w:r><w:t>" + value + "</w:t></w:r></w:p>";
const styleFile = '<w:styles xmlns:w="' + wordNs + '"/>';
const levelHeading = '<w:tc><w:tcPr><w:tcW w:w="737" w:type="dxa"/></w:tcPr>'
  + '<w:p><w:r><w:rPr><w:b/><w:sz w:val="18"/></w:rPr><w:t>Piętro</w:t></w:r></w:p></w:tc>';
addWordPart("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
  + '<Override PartName="/word/document.xml" ContentType="' + wordMime + '.main+xml"/>'
  + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
addWordPart("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
addWordPart("word/styles.xml", styleFile);
addWordPart("word/document.xml", '<w:document xmlns:w="' + wordNs + '"><w:body>'
  + paragraph("Struktura transakcji porównawczych") + paragraph("Najwięcej lokali znajdowało się w grupie „1–2 piętro”.")
  + paragraph("Średnia dla „3–4 piętro” i „5 piętro i wyżej”.")
  + paragraph("Porównaj cechy związane ze stanem technicznym, piętrem, ekspozycją.")
  + paragraph("Ocena ekspozycji, piętra oraz uwarunkowań.")
  + '<w:tbl><w:tblPr><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="737"/></w:tblGrid>'
  + '<w:tr>' + levelHeading + '</w:tr><w:tr><w:tc>' + paragraph("2") + '</w:tc></w:tr></w:tbl>'
  + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>'
  + '</w:body></w:document>');
const legacyWord = cfb.write(fixture, { type: "buffer", fileType: "zip", compression: true });
const requests = [];
const unexpected = [];
const errors = [];
const failedRequests = new Map();
const pendingInterceptions = new Set();
const interceptionErrors = [];
const downloads = join(runDir, "downloads");
const climateHazards = new Map(["flood", "flooding"].map(hazard => [climateUrl(hazard), hazard]));
await mkdir(downloads);
let page;
let browser;

async function evaluate(expression) {
  const wrapped = `(() => {
    const root = document.querySelector('[data-rcn]')?.shadowRoot;
    const el = id => root?.getElementById(id);
    const select = (id, value) => {
      el(id).value = value;
      el(id).dispatchEvent(new Event("change"));
    };
    return (${expression});
  })()`;
  const result = await page.command("Runtime.evaluate", { expression: wrapped, returnByValue: true });
  if (result.exceptionDetails) throw Error(result.result?.description || result.exceptionDetails.text);
  return result.result?.value;
}

async function check(expression) {
  for (let attempts = 0; attempts < 100; attempts += 1) {
    if (await evaluate(expression)) return;
    await delay(75);
  }
  throw new Error("Brak oczekiwanego stanu: " + expression + " · " + JSON.stringify(await evaluate(
    "({ page: document.querySelector('#module-view')?.textContent, status: el('status')?.textContent, polygon: el('polygonStatus')?.textContent })"
  )));
}

async function respond({ requestId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  const backend = Object.values(BACKENDS).find((item) => item.baseUrl === url.origin);
  const isTile = /^(?:[a-z]\.)?tile\.openstreetmap\.org$/.test(url.hostname)
    || url.hostname === "server.arcgisonline.com";
  const isReverse = url.href.startsWith("https://nominatim.openstreetmap.org/reverse?");
  let response;
  if (isTile) {
    response = new Response(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNgAAIAAAUAAel63DgAAAAASUVORK5CYII=", "base64"),
      { headers: { "content-type": "image/png" } });
  } else if (request.method === "GET" && climateHazards.has(url.href)) {
    response = Response.json({ info: {
      sector_id: "water", area_type: "gmina", danger_id: climateHazards.get(url.href),
      scenario: "rcp85", decade: "2041-2050", variable: "risk",
    }, data: [] });
  } else if (request.method === "GET" && url.origin + url.pathname === ADDRESS_URL
    && url.searchParams.get("request") === "GetAddress") {
    response = Response.json({ results: [] });
  } else if (backend && url.pathname === backend.healthPath && request.method === "GET") {
    response = Response.json({ ok: true });
  } else if (backend?.id === "RCN" || isReverse) {
    requests.push({ path: url.pathname + url.search, method: request.method, body: request.postData });
    if (request.method === "OPTIONS") {
      response = new Response(null, { status: 204 });
    } else if (request.method === "POST" && url.pathname === "/api/export_current.docx") {
      response = new Response(legacyWord, { headers: { "Content-Type": wordMime } });
    } else {
      response = await mock(url.pathname + url.search);
      if (url.pathname === "/api/search" && url.searchParams.get("street") === "Testowa") {
        const data = await response.json();
        data.diagnostics.used_teryt_gmina_fallback = true;
        response = Response.json(data);
      } else if (cspMode && url.pathname === "/api/search" && url.searchParams.get("layer") === "lokale"
        && !url.searchParams.get("street")) {
        const data = await response.json();
        const dates = data.records.map(row => row.date);
        // The RCN chart needs at least three eligible rates per month.
        data.records.forEach((row, index) => { row.date = dates[Math.floor(index / 3) * 3]; });
        response = Response.json(data);
      }
    }
  } else {
    unexpected.push(url.origin + url.pathname);
    return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  return page.command("Fetch.fulfillRequest", {
    requestId,
    responseCode: response.status,
    responseHeaders: [
      { name: "Content-Type", value: response.headers.get("content-type") ?? "application/json" },
      { name: "Access-Control-Allow-Origin", value: "*" },
      { name: "Access-Control-Allow-Methods", value: "GET,POST,OPTIONS" },
      { name: "Access-Control-Allow-Headers", value: "Content-Type" },
    ],
    body: Buffer.from(await response.arrayBuffer()).toString("base64"),
  });
}

async function capture(name) {
  const result = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(runDir, name), Buffer.from(result.data, "base64"));
}

async function checkPriceTooltip() {
  await evaluate("el('priceChart').scrollIntoView({ block: 'center' })");
  await evaluate(`(() => {
    const chart = window.Chart.getChart(el("priceChart"));
    chart.update("none");
    const data = chart.getDatasetMeta(0).data;
    const index = data.findIndex((point, index) => !point.skip && index > 0);
    const item = data[index];
    if (!item) throw Error("Fikstura CSP nie daje punktu na wykresie cen");
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index }], { x: item.x, y: item.y });
    chart.draw();
  })()`);
  await check("window.Chart.getChart(el('priceChart')).tooltip?.body?.some(row => row.lines.some(line => /Średnia|Mediana/.test(line)))");
  await check("window.Chart.getChart(el('priceChart')).tooltip.footer.some(line => line.includes('Liczba pozycji w miesiącu: 3'))");
  await capture("rcn-tooltip-csp.png");
}

async function readDownload(name) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      return await readFile(join(downloads, name));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await delay(75);
    }
  }
  throw new Error("Edge nie zakończył pobierania: " + name);
}

async function choosePlace() {
  await check("el('gmina_voivodeship')?.options.length === 2");
  await evaluate("select('gmina_voivodeship', 'warmińsko-mazurskie')");
  await check("el('gmina_powiat').options.length > 1");
  await evaluate("select('gmina_powiat', 'Olsztyn')");
  await check("el('gmina_gmina').options.length === 2");
  await evaluate("select('gmina_gmina', 'Olsztyn')");
  await check("el('gmina_miejscowosc').options.length === 2");
  await evaluate("select('gmina_miejscowosc', 'Olsztyn')");
  await check("el('status').textContent.includes('Wybrano miejscowość: Olsztyn')");
}

try {
  const { port, version } = await waitForDebugger(join(runDir, "profile"), child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Network.loadingFailed") failedRequests.set(params.requestId, params);
    if (method === "Fetch.requestPaused") {
      const task = respond(params).catch(async (error) => {
        interceptionErrors.push({ error, networkId: params.networkId, resourceType: params.resourceType });
        await page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }).catch(() => {});
      }).finally(() => pendingInterceptions.delete(task));
      pendingInterceptions.add(task);
    }
  };
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Network.enable");
  if (cspMode) await page.command("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.auditPolicyViolations = [];
    document.addEventListener("securitypolicyviolation", event => window.auditPolicyViolations.push({
      directive: event.effectiveDirective, blocked: event.blockedURI, disposition: event.disposition,
    }));
  ` });
  await page.command("Emulation.setTimezoneOverride", { timezoneId: "Europe/Warsaw" });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await page.command("Page.navigate", { url: origin + "/?rcn=demo#/rcn" });
  await choosePlace();
  assert.ok(await evaluate(`new Date().toLocaleDateString("sv-SE") === el("date_to").value`));
  await evaluate("el('searchBtn').click()");
  await check("el('rcn-map-count').textContent.includes('na mapie 11')");
  assert.ok(await evaluate("el('includeTentative').checked && !el('rcn-indicative-rates').hidden"));
  await evaluate("el('includeTentative').click()");
  await check("el('rcn-map-count').textContent.includes('na mapie 9')");
  assert.ok(await evaluate("el('rcn-demo-note').hidden === false && !!window.Chart.getChart(el('priceChart'))"));
  assert.equal(requests.length, 0);
  await evaluate("el('map').scrollIntoView()");
  await capture("rcn-demo.png");
  await evaluate("el('rcn-qualification').scrollIntoView()");
  await capture("rcn-klasy-stawek.png");
  assert.ok(await evaluate("!el('includeTentative').checked && el('rcn-rate-notice').textContent.includes('n=9')"));
  await evaluate("el('includeTentative').click()");
  await check("el('status').textContent.includes('W statystykach ceny/m²: 11')");
  assert.ok(await evaluate("window.Chart.getChart(el('histChart')).data.datasets[0].data.reduce((a,b)=>a+b,0) === 11"));
  await capture("rcn-z-niepotwierdzonymi.png");
  const firstRow = "el('resultsTable').querySelector('.exclude-row')";
  await evaluate(firstRow + ".click()");
  await check("el('status').textContent.includes('W statystykach ceny/m²: 10') && !el('rcn-rate-notice').textContent");
  await evaluate(firstRow + ".click(), el('includeTentative').click()");
  const excludeConfirmed = `[...el('resultsTable').querySelectorAll('tbody tr:not(.excluded)')]
    .find(row => [...row.cells].some(cell => cell.textContent === "Potwierdzona")).querySelector(".exclude-row").click()`;
  for (let i = 0; i < 6; i++) await evaluate(excludeConfirmed);
  await check("el('rcn-rate-notice').textContent.includes('n=3')");
  await evaluate(excludeConfirmed);
  await check("el('rcn-rate-notice').textContent.includes('Próba liczy 2')");
  await evaluate("el('pdfBtn').click()");
  await check("el('status').textContent.includes('Wygenerowano raport Word')");
  const compact = cfb.read(await readDownload("raport_rcn.docx"), { type: "buffer" });
  const compactXml = new TextDecoder().decode(cfb.find(compact, "/word/document.xml").content);
  assert.doesNotMatch(compactXml, /Mediana transakcyjna|Średnia transakcyjna/);
  assert.match(compactXml, /Próba liczy 2/);
  await rename(join(downloads, "raport_rcn.docx"), join(downloads, "lokale-proba-n2.docx"));
  await capture("rcn-proba-n2.png");
  const demoViolations = cspMode ? await evaluate("window.auditPolicyViolations") : [];
  const { encoded } = encodeContext({
    version: "2", source: "start", kind: "miejscowosc", match: "exact",
    voivodeship: { code: "28", name: "warmińsko-mazurskie" }, powiat: { code: "2862", name: "Olsztyn" },
    gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 },
    place: { simc7: "0964465", name: "Olsztyn", terc7: "2862011" },
    point: { lat: 53.778, lon: 20.48, role: "place", crs: "EPSG:4326" },
  });
  assert.ok(encoded);
  await page.command("Page.navigate", { url: origin + "/#/rcn?ctx=" + encoded });
  await check("el('status')?.textContent.includes('Wybrano moduł: Lokale') && el('city').value === 'Olsztyn'");
  assert.equal(requests.length, 0);
  await evaluate("el('street').value = 'Testowa'");
  await evaluate("el('searchBtn').click()");
  await check("el('resultsTable').tBodies[0].rows.length === 6");
  assert.ok(requests.some(({ path }) => path.includes("street=Testowa")));
  await check("!el('rcn-scope-warning').hidden && el('rcn-scope-warning').textContent.includes('całą gminę')");
  await evaluate("el('street').value = ''");
  await evaluate("select('subject_area_filter_mode', 'range'), el('subject_area_min').value = '10000'");
  await evaluate("el('searchBtn').click()");
  await check("el('resultsTable').tBodies[0].rows.length === 12");
  await check("el('rcn-scope-warning').hidden");
  assert.ok(await evaluate("el('rcn-map-count').textContent.includes('z lokalizacją 11')"));
  await evaluate("el('includeTentative').click()");
  await check("el('rcn-map-count').textContent.includes('z lokalizacją 9')");
  if (cspMode) await checkPriceTooltip();
  // Marker clicks may scroll the results container, but must keep the map in the viewport.
  await evaluate("el('map').scrollIntoView({ block: 'center', behavior: 'instant' })");
  await check("el('map').getBoundingClientRect().bottom > 200");
  await evaluate("el('resultsTable').closest('.table-wrap').style.maxHeight = '100px'");
  const mapScroll = await evaluate("scrollY");
  await evaluate("Array.from(el('map').querySelectorAll('.leaflet-overlay-pane path.leaflet-interactive')).at(-1).dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  await check("Boolean(el('map').querySelector('.analysis-map-popup'))");
  assert.ok(await evaluate(`(() => {
    const map = el("map");
    const content = map.querySelector(".leaflet-popup-content");
    content.classList.add("leaflet-popup-scrolled");
    const zoom = map.querySelector(".leaflet-control-zoom");
    const legend = el("mapLegend");
    const hidden = [zoom, legend].every(element => getComputedStyle(element).visibility === "hidden");
    content.classList.remove("leaflet-popup-scrolled");
    return hidden && [zoom, legend].every(element => getComputedStyle(element).visibility === "visible");
  })()`));
  await check("el('resultsTable').closest('.table-wrap').scrollTop > 0");
  await delay(500);
  assert.ok(Math.abs((await evaluate("scrollY")) - mapScroll) <= 1, "Kliknięcie transakcji pozostawia mapę w oknie");
  await evaluate("el('map').querySelector('.leaflet-popup-close-button').click()");
  await evaluate("el('resultsTable').closest('.table-wrap').style.maxHeight = ''");
  await evaluate("el('resultsTable').querySelector('input.exclude-row').click()");
  await check("el('rcn-map-count').textContent.includes('W analizie 8')");
  await evaluate("el('resultsTable').querySelector('thead button').click()");
  assert.ok(await evaluate("el('resultsTable').querySelector('[aria-sort=ascending]') && el('resultsTable').querySelector('.result-row.excluded')"));
  await evaluate("el('exportBtn').click()");
  await check("el('status').textContent.includes('Wyeksportowano XLSX: 8')");
  await evaluate("el('street').value = 'Zmiana po wyszukaniu'");
  await evaluate("el('pdfBtn').click()");
  await check("el('status').textContent.includes('Wygenerowano raport Word')");
  const workbook = xlsx.read(await readDownload("rcn_wyniki.xlsx"), { type: "buffer" });
  await rename(join(downloads, "rcn_wyniki.xlsx"), join(downloads, "lokale.xlsx"));
  const summary = new Map(xlsx.utils.sheet_to_json(workbook.Sheets.Statystyki, { header: 1 }));
  assert.equal(summary.get("Stawki w statystykach"), 8);
  assert.equal(summary.has("Ostrzeżenie"), false);
  assert.match(await evaluate("el('rcn-rate-notice').textContent"), /Próba mała \(n=8\)/);
  const word = cfb.read(await readDownload("raport_rcn.docx"), { type: "buffer" });
  const xml = new TextDecoder().decode(cfb.find(word, "/word/document.xml").content);
  for (const label of ["Kondygnacje 1–2", "Kondygnacje 3–4", "Kondygnacja 5 lub wyższa", "kondygnacją, ekspozycją", "kondygnacji oraz"]) assert.ok(xml.includes(label), label);
  assert.match(xml, /<w:b\/><w:sz w:val="18"\/><\/w:rPr><w:t>Kondy<\/w:t><w:softHyphen\/><w:t>gnacja<\/w:t>/);
  assert.match(xml, /<w:t>2<\/w:t>/);
  assert.doesNotMatch(xml, /Próba mała \(n=8\)/);
  assert.match(xml, /Kwalifikacja stawek RCN/);
  assert.doesNotMatch(xml, /piętr|Analiza cen ofertowych|Gemini/i);
  assert.equal(new TextDecoder().decode(cfb.find(word, "/word/styles.xml").content), styleFile);
  const posts = requests.filter(({ method }) => method === "POST");
  assert.deepEqual(posts.map(({ path, body }) => [path, JSON.parse(body).records.length]), [
    ["/api/export_current.docx", 8],
  ]);
  assert.equal(JSON.parse(posts[0].body).params.city, "Olsztyn");
  assert.equal(JSON.parse(posts[0].body).params.street, undefined);
  await evaluate("el('street').value = '', el('subject_area_min').value = '', select('subject_area_filter_mode', 'all')");
  await evaluate("el('similarBtn').click()");
  await check("el('resultsTable').tBodies[0].rows.length === 12");
  assert.ok(requests.some(({ path }) => path.includes("similar_mode=true")));
  await evaluate("root.querySelector('[data-module=grunt_niezabudowany]').click()");
  await evaluate("el('searchBtn').click()");
  await check("el('stats').textContent.includes('Mediana cena/m² gruntu')");
  assert.ok(requests.some(({ path }) => path.includes("land_record_mode=unbuilt_land")));
  await check("el('status').textContent.includes('W tabeli: 12') && el('status').textContent.includes('W statystykach ceny/m²: 10')");
  await check("el('resultsTable').textContent.includes('Brak potwierdzenia, że cena obejmuje wyłącznie powierzchnię tej działki')");
  await evaluate("el('exportBtn').click()");
  await check("el('status').textContent.includes('Wyeksportowano XLSX: 10')");
  const landBook = xlsx.read(await readDownload("rcn_wyniki.xlsx"), { type: "buffer" });
  const landAudit = xlsx.utils.sheet_to_json(landBook.Sheets.AUDYT_RCN);
  const unsafe = landAudit.find((row) => row["Cena w rekordzie (zł)"] === 900000);
  assert.equal(unsafe.Klasa, "Niepotwierdzona");
  assert.equal(unsafe["Stawka w analizie (zł/m²)"], undefined);
  assert.equal(xlsx.utils.sheet_to_json(landBook.Sheets.Transakcje).length, 10);
  await rename(join(downloads, "rcn_wyniki.xlsx"), join(downloads, "grunt-niezabudowany.xlsx"));
  await evaluate(`[...el('resultsTable').querySelectorAll('.result-row')]
    .find((row) => row.textContent.includes('Brak potwierdzenia, że cena obejmuje wyłącznie powierzchnię tej działki'))
    ?.scrollIntoView({ block: 'center' })`);
  await capture("rcn-grunt-weryfikacja.png");
  await evaluate(`[...el('resultsTable').querySelectorAll('.result-row')]
    .find((row) => row.textContent.includes('Brak potwierdzenia, że cena obejmuje wyłącznie powierzchnię tej działki'))
    ?.querySelector('input.exclude-row').click()`);
  await check("el('resultsTable').querySelectorAll('.result-row.excluded').length === 1");
  await check("el('status').textContent.includes('Pominięto ręcznie: 1')");
  await evaluate("el('price_m2_max').value = '200'");
  await evaluate("el('similarBtn').click()");
  await check("el('resultsTable').tBodies[0].rows.length === 2");
  assert.ok(requests.some(({ path }) => path.includes("similar_mode=true") && path.includes("price_m2_max=200")));
  await evaluate("el('price_m2_max').value = ''");
  await evaluate("root.querySelector('[data-module=grunt_zabudowany]').click(), select('area_mode', 'radius'), el('radius_m').value = '5000'");
  await evaluate("el('searchBtn').click()");
  await check("el('stats').textContent.includes('Wskaźnik na pow. użytkowej RCN')");
  assert.ok(requests.some(({ path }) => path.includes("land_record_mode=built_land") && path.includes("radius_m=5000")));
  await evaluate("el('map').scrollIntoView()");
  await capture("rcn-budynki.png");
  await evaluate("select('area_mode', 'none'), el('gmina_mode').click()");
  await evaluate("el('searchBtn').click()");
  await check("el('resultsTable').tBodies[0].rows.length === 12");
  assert.ok(requests.some(({ path }) => path.includes("area_admin_level=gmina") && path.includes("gmina_teryt6=286201")));
  await evaluate("select('area_mode', 'polygon')");
  await evaluate("el('map').scrollIntoView({ block: 'center' })");
  const bounds = await evaluate("el('map').getBoundingClientRect().toJSON()");
  async function mapClick(x, y) {
    await page.command("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await page.command("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  }
  for (const [xRatio, yRatio] of [[.18, .23], [.47, .25], [.23, .68]]) {
    await mapClick(bounds.left + bounds.width * xRatio, bounds.top + bounds.height * yRatio);
  }
  await check("el('polygonStatus').textContent.includes('Dodano 3 pkt')");
  const first = await evaluate("el('map').querySelector('.rcn-polygon-close').getBoundingClientRect().toJSON()");
  await mapClick(first.left + first.width / 2, first.top + first.height / 2);
  await check("el('polygonStatus').textContent.includes('Obszar zamknięty. Liczba punktów 3')");
  await evaluate("el('searchBtn').click()");
  await check("!el('searchBtn').disabled");
  const polygonRequest = requests.find(({ path }) => path.includes("area_mode=polygon"));
  assert.equal(new URL(polygonRequest.path, origin).searchParams.get("polygon").split("|").length, 3);
  await evaluate("el('clearPolygon').click()");
  await check("el('areaModeLabel').textContent === '0 pkt'");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 820, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('#module-view').scrollIntoView()");
  await capture("rcn-mobile.png");
  assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"));
  await evaluate("document.querySelector('[data-module-link=start]').click()");
  await check("!document.querySelector('[data-rcn]')");
  await evaluate("document.querySelector('[data-module-link=rcn]').click()");
  await check("el('map')?.classList.contains('leaflet-container')");
  if (cspMode) {
    const violations = [...demoViolations, ...await evaluate("window.auditPolicyViolations")];
    await writeFile(join(runDir, "csp-violations.json"), JSON.stringify(violations, null, 2));
    assert.deepEqual(violations, []);
  }
  while (pendingInterceptions.size) await Promise.all(pendingInterceptions);
  const canceledInterceptions = [];
  for (const { error, networkId, resourceType } of interceptionErrors) {
    const failure = failedRequests.get(networkId);
    if (isCanceledFixtureInterception(error, failure)) {
      canceledInterceptions.push({ resourceType, reason: failure.errorText });
    } else {
      errors.push(error.message);
    }
  }
  await writeFile(join(runDir, "cdp-interceptions.json"), JSON.stringify({ canceledInterceptions, errors }, null, 2));
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  await writeFile(join(runDir, "result.json"), JSON.stringify({ externalRequestsSent: 0, requests: requests.map(({ path, method }) => ({ path, method })) }, null, 2));
  console.log("PASS RCN demo, lokalizacja ze Startu, trzy tryby, filtry, mapa, wykres, wykluczenia, eksporty i responsywność. " + runDir);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
