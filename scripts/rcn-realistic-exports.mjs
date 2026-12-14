import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { climateUrl } from "../app/js/location/property-verification.js";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { planningSmokeFixture } from "./planning-smoke-fixtures.mjs";
import { checkWordExportParts } from "./rcn-word-export-check.mjs";
import { fixtureWord, fixturePictures } from "./rcn-realistic-word.mjs";
import { exportLocation, fixtureExpected, offersExportFixture, rcnSearchFixture, selectedOfferIds } from "./rcn-realistic-fixture.mjs";

const [headed, browserFlag, browserPath, taskFlag, task = "rcn-fikstury-eksportow"] = process.argv.slice(2);
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserPath && (!taskFlag || taskFlag === "--task"),
  'Użycie: node scripts/rcn-realistic-exports.mjs --headed --browser "<ścieżka Edge>" [--task nazwa]');
const browserExecutable = chooseBrowserPath({ explicitPath: browserPath });
assert.ok(browserExecutable);
const resultDir = resolve(".local-results", "rcn-realistic-exports");
await mkdir(resultDir, { recursive: true });
const output = await mkdtemp(join(resultDir, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet przeglądarkowy."); } finally { await budget.close(); }
console.log("Dowody: " + output);

const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const xlsx = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
const profile = join(output, "profile");
const child = spawn(browserExecutable, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const errors = [], intercepted = [], unexpected = [];
const city = exportLocation.place.name;
const rcnResponse = rcnSearchFixture(), offersResponse = offersExportFixture();
const sourceRows = new Map(rcnResponse.records.map(row => [row.transaction_id, row]));
const html = new TextDecoder("utf-8", { fatal: true });
const polish = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
const expectedClasses = ["Potwierdzona", "Niepotwierdzona", "Wykluczona"];
let browser, page, pictures, wordPayload, wordBase;

function archive(bytes) { return xlsx.CFB.read(bytes, { type: "buffer" }); }
function section(file, part) {
  const match = xlsx.CFB.find(file, "/" + part);
  assert.ok(match, "Brak części " + part);
  return html.decode(match.content);
}
function xmlRows(xml) {
  return [...xml.matchAll(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g)].map(([row]) =>
    [...row.matchAll(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g)].map(([cell]) =>
      [...cell.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(([, text]) => text).join("").trim()));
}
function localized(value) { return Number(value.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".").match(/^-?[\d.]+/)?.[0]); }

async function respond({ requestId, networkId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  const backend = Object.values(BACKENDS).find(item => item.baseUrl === url.origin);
  const isTile = /^(?:[a-z]\.)?tile\.openstreetmap\.org$/.test(url.hostname)
    || url.hostname === "server.arcgisonline.com";
  const method = request.method;
  const cross = [{ name: "Access-Control-Allow-Origin", value: origin },
    { name: "Access-Control-Allow-Methods", value: "GET,POST,OPTIONS" },
    { name: "Access-Control-Allow-Headers", value: "content-type" }];
  function fulfill(type, bytes, code = 200) {
    return page.command("Fetch.fulfillRequest", {
      requestId, responseCode: code, responseHeaders: [...cross, { name: "Content-Type", value: type }],
      body: Buffer.from(bytes).toString("base64"),
    });
  }
  const json = data => fulfill("application/json", JSON.stringify(data));
  intercepted.push(method + " " + url.pathname);
  if (method === "GET" && isTile) {
    const fixture = planningSmokeFixture(url.href);
    return page.command("Fetch.fulfillRequest", { requestId, ...fixture });
  }
  if (method === "GET" && backend?.healthPath === url.pathname) return json({ ok: true });
  if (method === "GET" && ["flood", "flooding"].some(hazard => climateUrl(hazard) === url.href)) return json({ data: [] });
  if (method === "GET" && backend?.id === "RCN" && url.pathname === "/api/search") {
    assert.equal(url.searchParams.get("city"), city);
    assert.equal(url.searchParams.get("layer"), "lokale");
    return json(rcnResponse);
  }
  if (method === "GET" && backend?.id === "Oferty" && url.pathname === "/api/live/combined") {
    assert.equal(url.searchParams.get("location"), city);
    assert.equal(url.searchParams.get("propertyType"), "mieszkanie");
    return json(offersResponse);
  }
  if (backend?.id === "RCN" && url.pathname === "/api/export_current.docx") {
    if (method === "OPTIONS") {
      return page.command("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: cross });
    }
    if (method === "POST") {
      const raw = request.postData ?? (await page.command("Network.getRequestPostData", { requestId: networkId })).postData;
      wordPayload = JSON.parse(raw);
      wordBase = fixtureWord(xlsx.CFB, wordPayload.records, pictures);
      return fulfill("application/vnd.openxmlformats-officedocument.wordprocessingml.document", wordBase);
    }
  }
  unexpected.push(method + " " + url.origin + url.pathname);
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const root = document.querySelector("[data-rcn]")?.shadowRoot;
      const rcn = id => root?.getElementById(id);
      const offer = id => document.querySelector('[data-oferty] [data-part="' + id + '"]');
      const report = id => document.querySelector('[data-report-section="' + id + '"]');
      const go = route => document.querySelector('[data-module-link="' + route + '"]').click();
      return (${expression});
    })()`, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function check(expression) {
  for (let attempt = 0; attempt < 110; attempt++) {
    if (await evaluate(expression)) return;
    if (errors.length) throw new Error(errors.join("\n"));
    await delay(65);
  }
  throw new Error(expression + " · " + await evaluate("rcn('status')?.textContent ?? offer('status')?.textContent ?? document.querySelector('main')?.textContent.slice(0,180)"));
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function download(pattern) {
  for (let i = 0; i < 80; i++) {
    const name = (await readdir(output)).find(item => pattern.test(item));
    if (name) return { name, bytes: await readFile(join(output, name)) };
    if (errors.length) throw new Error(errors.join("\n"));
    await delay(75);
  }
  throw new Error("Nie pobrano " + pattern + " · " + await evaluate("rcn('status')?.textContent ?? offer('exportStatus')?.textContent"));
}

function assertMetrics(facts, expected) {
  for (const [label, value] of [["Stawki w statystykach", expected.count], ["Mediana transakcyjna", expected.median],
    ["Średnia transakcyjna", expected.mean], ...expectedClasses.map((name, i) => [name, fixtureExpected.classes[i]])]) {
    const got = facts.get(label);
    assert.equal(typeof got === "number" ? got : localized(got ?? ""), value, label);
  }
}

async function checkUi(expected) {
  await check(`rcn('status').textContent.includes('W tabeli: 48') && rcn('status').textContent.includes('W statystykach ceny/m²: ${expected.count}')`);
  const result = await evaluate(`({
    facts: [...rcn('rcn-rate-facts').querySelectorAll('dt')].map(dt => [dt.textContent, dt.nextElementSibling.textContent]),
    notice: rcn('rcn-rate-notice').textContent,
    rows: rcn('resultsTable').tBodies[0].rows.length,
    points: rcn('rcn-map-count').textContent,
    chart: window.Chart.getChart(rcn('priceChart')).data.datasets[0].data.filter(Number.isFinite).length,
  })`);
  assert.equal(result.rows, 48);
  assertMetrics(new Map(result.facts), expected);
  assert.equal(result.notice.includes("Próba mała"), expected.count === 8);
  assert.match(result.points, new RegExp("na mapie " + expected.count + "\\b"));
  assert.equal(result.chart, expected.count / 4);
  return result;
}

function verifyWorkbook(bytes, expected) {
  const workbook = xlsx.read(bytes, { type: "buffer", cellNF: true, cellStyles: true });
  assert.deepEqual(workbook.SheetNames, ["Transakcje", "Statystyki", "Średnie wg ulic", "Diagnostyka", "Audyt filtrów", "AUDYT_RCN"]);
  const rows = name => xlsx.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: null });
  const [, ...active] = rows("Transakcje");
  const [, ...audit] = rows("AUDYT_RCN");
  const facts = new Map(rows("Statystyki").slice(1));
  assertMetrics(facts, expected);
  assert.equal(active.length, expected.count);
  assert.equal(audit.length, 48);
  assert.deepEqual(expectedClasses.map(label => audit.filter(row => row[7] === label).length), fixtureExpected.classes);
  assert.ok(audit.filter(row => row[7] === "Wykluczona").every(row => row[6] === null && /Akt mieszany/.test(row[8])));
  assert.ok(active.every(row => sourceRows.get(row[14])?.price_m2 === row[6]));
  assert.equal(facts.has("Ostrzeżenie"), expected.count === 8);
  const file = archive(bytes);
  for (const [i, name] of workbook.SheetNames.entries()) {
    const sheet = workbook.Sheets[name];
    assert.ok(sheet["!cols"].every(col => col.width >= 10), name);
    assert.ok(Object.values(sheet).every(cell => !(cell?.t === "e") && !cell?.f), name);
    assert.match(section(file, "xl/worksheets/sheet" + (i + 1) + ".xml"), /ySplit="1"[^>]+state="frozen"/, name);
  }
  const table = workbook.Sheets.Transakcje;
  assert.equal(table.C2.t, "n");
  assert.equal(table.C2.z, "#,##0.00");
  assert.equal(table.D2.z, "0.00");
  assert.match(table.B2.v, /Żółte Łąki/);
  assert.equal(rows("Średnie wg ulic").slice(1).reduce((sum, row) => sum + row[1], 0), expected.count);
}

async function word(name, expected, offers) {
  const wanted = rcnResponse.records.filter(row => expected.count === 8 ? row.act_rate_status === "confirmed" : row.act_rate_status !== "excluded");
  const generated = await evaluate("(" + fixturePictures.toString() + ")(" + JSON.stringify(wanted) + ", 'priceChart')");
  pictures = Object.fromEntries(Object.entries(generated).map(([key, image]) => [key, Buffer.from(image, "base64")]));
  wordBase = null;
  await evaluate("rcn('pdfBtn').click()");
  const { bytes } = await download(new RegExp("^" + name + "\\.docx$"));
  const file = archive(bytes), xml = section(file, "word/document.xml");
  assert.ok(wordBase, "Brak żądania aplikacji o Word.");
  checkWordExportParts(archive(wordBase), file, { combined: Boolean(offers) });
  assert.deepEqual(wordPayload.records.map(record => record.transaction_id).sort(), wanted.map(row => row.transaction_id).sort());
  assert.ok(wordPayload.records.every(record => record.price_m2 === sourceRows.get(record.transaction_id)?.price_m2));
  assertMetrics(new Map(xmlRows(xml).filter(row => row.length === 2)), expected);
  const mapLegend = xml.split("</w:p>").find(paragraph => paragraph.includes("Cena transakcyjna za m² [zł]"));
  assert.ok(mapLegend, "Brak legendy skali cen.");
  for (const limit of [expected.min, expected.max]) assert.ok(mapLegend.includes(polish.format(limit)), "Granica legendy");
  assert.match(xml, />Kondy<\/w:t><w:softHyphen\/><w:t>gnacja</);
  assert.doesNotMatch(xml, />Piętro</);
  assert.equal((xml.match(/<w:drawing>/g) ?? []).length, 2);
  assert.equal((xml.match(/<w:tbl>/g) ?? []).length, offers ? 7 : 3);
  assert.match(xml, /Żółte Łąki/);
  assert.equal(xml.includes("Próba mała (n=8)"), expected.count === 8);
  if (offers) {
    const appendix = xml.slice(xml.indexOf("Analiza cen ofertowych"));
    assert.ok(xml.indexOf("Kwalifikacja stawek RCN") < xml.indexOf("Analiza cen ofertowych"));
    const prices = new Map(xmlRows(appendix).map(([label, ...values]) => [label, values]));
    assert.deepEqual(prices.get("Cena za m² (zł/m²)").map(localized), [offers.count, offers.median, offers.mean]);
    assert.deepEqual(prices.get("Cena całkowita (zł)").map(localized), [offers.count, offers.totalMedian, offers.totalMean]);
    assert.match(appendix, /Rozkład cen całkowitych w zł/);
    assert.match(appendix, /Rozkład cen za m² w zł/);
    assert.match(appendix, offers.count === 4 ? /Tylko zaznaczone · 4 z 12/ : /Wszystkie wyniki · 12 ofert/);
  } else assert.doesNotMatch(xml, /Analiza cen ofertowych/);
}

try {
  const debuggerInfo = await waitForDebugger(profile, child);
  browser = new CdpConnection(debuggerInfo.version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + debuggerInfo.port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") void respond(params).catch(error => {
      errors.push(error.message);
      return page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "Failed" }).catch(() => {});
    });
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Network.enable", { maxPostDataSize: 1_000_000 });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: output });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 980, deviceScaleFactor: 1, mobile: false });
  const { encoded } = encodeContext(exportLocation);
  assert.ok(encoded);
  await page.command("Page.navigate", { url: origin + "/#/rcn?ctx=" + encoded });
  await check(`rcn('city')?.value === ${JSON.stringify(city)} && !rcn('searchBtn').disabled`);
  await evaluate("rcn('searchBtn').click()");
  await checkUi(fixtureExpected.expanded);
  await evaluate("rcn('includeTentative').click()");
  const base = await checkUi(fixtureExpected.base);
  await evaluate("rcn('rcn-qualification').scrollIntoView()");
  await screenshot("rcn-proba-8");
  await word("raport_rcn", fixtureExpected.base);
  await evaluate("rcn('exportBtn').click()");
  const baseXlsx = await download(/^rcn_wyniki\.xlsx$/);
  verifyWorkbook(baseXlsx.bytes, fixtureExpected.base);
  await rename(join(output, baseXlsx.name), join(output, "rcn-potwierdzone.xlsx"));

  await evaluate("rcn('includeTentative').click()");
  const expanded = await checkUi(fixtureExpected.expanded);
  await evaluate("rcn('exportBtn').click()");
  verifyWorkbook((await download(/^rcn_wyniki\.xlsx$/)).bytes, fixtureExpected.expanded);
  await evaluate("go('oferty')");
  await check("offer('submit') && !offer('submit').disabled");
  await evaluate("offer('mode').value = 'none', offer('form').requestSubmit()");
  await check("offer('offers').children.length === 12");
  await evaluate(`${JSON.stringify(selectedOfferIds)}.forEach(id => offer('offers').querySelector('[data-offer="' + id + '"]').click())`);
  await check("offer('selected').children.length === 4");
  await evaluate("offer('export').click()");
  const selectedFile = await download(/^wybrane_oferty_.*\.xlsx$/);
  const offerBook = xlsx.read(selectedFile.bytes, { type: "buffer", cellNF: true, cellStyles: true });
  assert.deepEqual(offerBook.SheetNames, ["Wybrane oferty"]);
  const offerSheet = offerBook.Sheets["Wybrane oferty"];
  const offerRows = xlsx.utils.sheet_to_json(offerSheet, { header: 1 }).slice(1);
  assert.deepEqual(offerRows.map(row => row[7]).sort((a,b) => a-b), selectedOfferIds.map(id => offersResponse.offers[id].priceM2));
  assert.equal(offerSheet.F2.z, "#,##0.00");
  assert.ok(offerSheet["!cols"].every(col => col.width > 5));
  assert.ok(!Object.values(offerSheet).some(cell => cell?.f || cell?.t === "e"));
  const offersFrozen = /state="frozen"/.test(section(archive(selectedFile.bytes), "xl/worksheets/sheet1.xml"));

  await evaluate("go('rcn')");
  await check("!rcn('includeOffers').disabled && !rcn('pdfBtn').disabled");
  await evaluate("rcn('includeOffers').click()");
  await word("raport_rcn_z_ofertami", fixtureExpected.expanded, fixtureExpected.allOffers);
  await evaluate("rcn('reportOffersScope').value = 'selected', rcn('reportOffersScope').dispatchEvent(new Event('change'))");
  await word("raport_rcn_z_zaznaczonymi_ofertami", fixtureExpected.expanded, fixtureExpected.selectedOffers);

  await evaluate("go('raport')");
  await check("report('rcn') && report('oferty') && !document.getElementById('combined-download').disabled");
  const reportFacts = await evaluate(`({
    sections: [...document.querySelectorAll('[data-report-section]')].map(card => card.dataset.reportSection),
    rcn: [...report('rcn').querySelectorAll('tbody tr')].map(row => [...row.cells].map(cell => cell.textContent)),
    offers: [...report('oferty').querySelectorAll('tbody tr')].map(row => [...row.cells].map(cell => cell.textContent)),
  })`);
  assert.deepEqual(reportFacts.sections, ["verification", "rcn", "oferty"]);
  assertMetrics(new Map(reportFacts.rcn), fixtureExpected.expanded);
  const aggregatedOffers = new Map(reportFacts.offers);
  assert.equal(localized(aggregatedOffers.get("Mediana ofertowa")), fixtureExpected.allOffers.median);
  assert.equal(localized(aggregatedOffers.get("Średnia ofertowa")), fixtureExpected.allOffers.mean);
  await screenshot("raport-zbiorczy");
  await evaluate("document.getElementById('combined-download').click()");
  const pdf = await download(/^raport_zbiorczy_0201011\.pdf$/);
  assert.equal(pdf.bytes.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.ok(pdf.bytes.subarray(-32).includes(Buffer.from("%%EOF")));
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await writeFile(join(output, "result.json"), JSON.stringify({ externalRequestsSent: 0, intercepted, base, expanded, reportFacts, offersFrozen }, null, 2));
  console.log("PASS 3 Word, 2 XLSX RCN, XLSX Ofert i PDF zbiorczy.");
} catch (error) {
  await screenshot("blad").catch(() => {});
  throw error;
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close(); browser?.close();
  if (!browser) child.kill();
  server.close();
}
