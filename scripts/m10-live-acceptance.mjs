import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { areaUrl, addressUrl } from "../app/js/location/start-client.js";
import { buildParcelUrl } from "../app/js/modules/dzialki/search.js";
import { buildEgibGeometryUrl, KIEG_ENDPOINT } from "../app/js/modules/dzialki/egib.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, browserFlag, edge, parcelFlag, parcelId] = process.argv.slice(2);
assert.ok(headed === "--headed" && browserFlag === "--browser" && edge && parcelFlag === "--parcel"
  && /^\d{6}_\d\.\d{4}\.\d+(?:\/\d+)?$/.test(parcelId ?? ""),
  'Użycie: node scripts/m10-live-acceptance.mjs --headed --browser "ścieżka do Edge" --parcel identyfikator');
const browserPath = chooseBrowserPath({ explicitPath: edge });
assert.ok(browserPath);
const task = "m10-live-acceptance";
const artifacts = resolve(".local-results", task);
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
if (!await budget.reserveLaunch()) { await budget.close(); throw new Error("Wyczerpano budżet odbioru."); }

const place = { name: "Olsztyn" };
const street = { name: "Aleja Warszawska" };
const comparisonAddress = "Olsztyn, Aleja Warszawska";
const parcelUrl = buildParcelUrl(parcelId.slice(0, 13), parcelId.slice(14));
const proj = createRequire(import.meta.url)("../app/vendor/dzialki/proj4-2.9.0/proj4.js");
proj.defs("EPSG:2180", "+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
const [minX, minY] = proj("EPSG:4326", "EPSG:2180", [20.46, 53.76]);
const [maxX, maxY] = proj("EPSG:4326", "EPSG:2180", [20.50, 53.79]);
const lower = [minY, minX].map(Math.round).join(" ");
const upper = [maxY, maxX].map(Math.round).join(" ");
const filter = '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2"><fes:And>'
  + '<fes:BBOX><fes:ValueReference>msGeometry</fes:ValueReference><gml:Envelope srsName="urn:ogc:def:crs:EPSG::2180">'
  + "<gml:lowerCorner>" + lower + "</gml:lowerCorner><gml:upperCorner>" + upper + "</gml:upperCorner></gml:Envelope></fes:BBOX>"
  + "<fes:PropertyIsGreaterThanOrEqualTo><fes:ValueReference>DOK_DATA</fes:ValueReference><fes:Literal>2022-01-01</fes:Literal></fes:PropertyIsGreaterThanOrEqualTo>"
  + "<fes:PropertyIsGreaterThan><fes:ValueReference>LOK_CENA_BRUTTO</fes:ValueReference><fes:Literal>0</fes:Literal></fes:PropertyIsGreaterThan></fes:And></fes:Filter>";
const wfs = new URL("https://mapy.geoportal.gov.pl/wss/service/rcn");
wfs.search = new URLSearchParams({
  SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: "ms:lokale", COUNT: "24", STARTINDEX: "0",
  SORTBY: "DOK_DATA D", FILTER: filter,
  PROPERTYNAME: "DOK_DATA,LOK_POW_UZYT,LOK_CENA_BRUTTO,LOK_NR_KOND,LOK_FUNKCJA",
});
const publicRoutes = new Map([
  [areaUrl("2862011"), "PRG"],
  [addressUrl(place, { ...street, number: "5" }), "UUG adres"],
  [addressUrl(place, street), "UUG ulica"],
  [addressUrl(place), "UUG miejscowość"],
  [parcelUrl, "ULDK obrys"],
  [buildEgibGeometryUrl(parcelId), "ULDK EGiB"],
  [wfs.href, "Geoportal WFS RCN"],
]);
const sent = new Map();
const outcomes = [];
const errors = [];
let rcnRows = [];
let searchedRows = [];
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
let browser;
let page;

function publicRoute(url) {
  const exact = publicRoutes.get(url.href);
  if (exact) return exact;
  const query = url.searchParams;
  const bbox = query.get("BBOX")?.split(",").map(Number);
  if (url.origin + url.pathname === KIEG_ENDPOINT
      && query.get("SERVICE") === "WMS" && query.get("VERSION") === "1.1.1"
      && query.get("REQUEST") === "GetFeatureInfo" && query.get("SRS") === "EPSG:2180"
      && query.get("LAYERS") === "dzialki" && query.get("QUERY_LAYERS") === "dzialki"
      && query.get("INFO_FORMAT") === "text/xml" && query.get("WIDTH") === "1000" && query.get("HEIGHT") === "1000"
      && query.get("X") === "500" && query.get("Y") === "500"
      && query.get("FORMAT") === "image/png" && query.get("TRANSPARENT") === "TRUE"
      && bbox?.length === 4 && bbox.every((value) => Number.isFinite(value) && value >= 0 && value < 1e6)
      && Math.abs(bbox[2] - bbox[0] - 200) < 1e-5 && Math.abs(bbox[3] - bbox[1] - 200) < 1e-5) return "KIEG EGiB";
  return null;
}

async function handle({ requestId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  const source = request.method === "GET" && publicRoute(url);
  const cap = ["PRG", "ULDK obrys", "ULDK EGiB", "KIEG EGiB"].includes(source) ? 3 : 1;
  if (source && (sent.get(source) ?? 0) < cap) {
    sent.set(source, (sent.get(source) ?? 0) + 1);
    if (!await budget.reserveRequest(url.href)) return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    return page.command("Fetch.continueRequest", { requestId });
  }
  const fulfill = (body, contentType = "application/json") => page.command("Fetch.fulfillRequest", {
    requestId, responseCode: 200, body: Buffer.from(body).toString("base64"),
    responseHeaders: [{ name: "Content-Type", value: contentType }, { name: "Access-Control-Allow-Origin", value: "*" }],
  });
  if (!source && request.method === "GET" && url.origin === BACKENDS.RCN.baseUrl && url.pathname === "/api/search" && rcnRows.length) {
    const from = url.searchParams.get("date_from");
    const to = url.searchParams.get("date_to");
    const records = rcnRows.filter(({ date }) => (!from || date >= from) && (!to || date <= to));
    searchedRows = records;
    // Replay incomplete dates too, so the browser validates its own date filter.
    const undated = rcnRows.filter(({ date }) => !date);
    return fulfill(JSON.stringify({ records: [...records, ...undated], diagnostics: { source_label: "Próbka WFS Geoportalu" } }));
  }
  if (!source && request.method === "GET" && (request.headers.Accept ?? request.headers.accept ?? "").includes("image/")) {
    return fulfill('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8eeed"/></svg>', "image/svg+xml");
  }
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

async function evaluate(expression, timeout = 15000) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(async () => {
      const id = (name) => document.getElementById("start-" + name);
      const rcn = (name) => document.querySelector("[data-rcn]")?.shadowRoot?.getElementById(name);
      const part = (module, name) => document.querySelector("[data-" + module + "]")?.querySelector('[data-part="' + name + '"]');
      const field = (name) => part("podobne","comparisons")?.querySelector('[data-field="' + name + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const change = (element, value, event = "change") => {
        element.value = value;
        element.dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${expression});
    })()`, awaitPromise: true, returnByValue: true,
  }, timeout);
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function check(expression, timeout = 18000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await delay(120);
  }
  throw new Error(expression + " · " + await evaluate(
    "id('status')?.textContent ?? rcn('status')?.textContent ?? document.querySelector('#module-view')?.innerText.slice(0, 250)",
  ));
}

async function step(name, work) {
  const started = Date.now();
  try {
    const detail = await work();
    outcomes.push({ name, pass: true, ms: Date.now() - started, detail });
    console.log("PASS " + name);
    return true;
  } catch (error) {
    outcomes.push({ name, pass: false, ms: Date.now() - started, detail: String(error.message).slice(0, 350) });
    console.log("NIEPOTWIERDZONE " + name + " · " + error.message);
    return false;
  } finally {
    const { data } = await page.command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
  }
}

async function start() {
  await page.command("Page.navigate", { url: origin + "/#/start" });
  await check("id('voiv')?.options.length === 17 && document.querySelector('#start-map.leaflet-container')");
  await evaluate("document.getElementById('clear-location').click()");
  await check("!id('submit').disabled && !location.hash.includes('ctx=')");
}

async function city() {
  await evaluate("change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465')");
}

async function readPdf(name) {
  for (let i = 0; i < 80; i += 1) {
    const pdf = await readFile(join(output, name)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (pdf?.subarray(-30).includes(Buffer.from("%%EOF"))) {
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      return pdf.length;
    }
    await delay(120);
  }
  throw new Error("Brak pobranego PDF.");
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(targets.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") void handle(params).catch((error) => {
      if (!/invalid interceptionid|invalid requestid|invalid request id/i.test(error.message)) errors.push(error.message);
      void page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }).catch(() => {});
    });
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Page.bringToFront");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: output });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  const area = await step("start-prg", async () => {
    await start();
    await evaluate("change(id('voiv'),'28'), change(id('county'),'2862'), change(id('commune'),'2862011'), id('form').requestSubmit()");
    await check("id('map-caption').textContent.includes('Granica gminy') && document.querySelector('#start-map .leaflet-overlay-pane path')");
    return "Obrys gminy Olsztyn";
  });
  if (area) await step("gminy-bdl", async () => {
    await evaluate("go('gminy')");
    await check("part('gminy','target')?.value === 'Olsztyn' && !part('gminy','filters').disabled");
    await evaluate("part('gminy','form').requestSubmit()");
    await check("part('gminy','ranking').firstElementChild?.textContent.includes('Nowy Sącz')");
    const count = await evaluate("part('gminy','count').textContent.replace(/[^0-9]/g, '')");
    assert.equal(count, "2478");
    await evaluate("part('gminy','ranking').querySelector('input').click(), part('gminy','compare').click(), part('gminy','export').click()");
    return { count: Number(count), pdfBytes: await readPdf("porownanie-gmin-2862011.pdf") };
  });
  const address = await step("start-uug", async () => {
    await start();
    await evaluate("change(id('mode'), 'address')");
    await city();
    await check("Array.from(id('street').options).some(x => x.value === '38564')");
    await evaluate("change(id('street'), '38564'), change(id('house'),'5','input'), id('form').requestSubmit()");
    await check("id('map-caption').textContent.includes('Punkt adresowy') && document.querySelector('#start-map .leaflet-overlay-pane path')");
    return "Punkt adresowy z GUGiK";
  });
  if (address) await step("podobne-uug", async () => {
    await evaluate("go('podobne')");
    await check("field('address') && !field('form').hidden");
    await evaluate("change(field('address'), " + JSON.stringify(comparisonAddress) + ", 'input'), field('form').requestSubmit()");
    await check("field('distance')?.textContent && !field('distance').textContent.endsWith('—')");
    return evaluate("field('distance').textContent");
  });
  const parcel = await step("start-uldk", async () => {
    await start();
    await evaluate("change(id('mode'), 'parcel'), change(id('parcel-id'), " + JSON.stringify(parcelId) + ", 'input'), id('form').requestSubmit()");
    await check("id('map-caption').textContent.includes('Obrys działki') && document.querySelector('#start-map .leaflet-overlay-pane path')");
    return "Obrys z ULDK";
  });
  if (parcel) await step("dzialki-egib", async () => {
    await evaluate("go('dzialki')");
    await check("document.querySelector('[class*=dzialki-selection-pane] path')");
    await check("document.getElementById('dzialki-parcel-report')?.dataset.egibState === 'ready'", 22000);
    const area = await evaluate(`[...document.querySelectorAll('#dzialki-parcel-report dt')]
      .find((item) => item.textContent.startsWith('Powierzchnia'))?.nextElementSibling.textContent.trim()`);
    assert.match(area, /\d.*(?:ha|m²)/);
    return { area };
  });
  if (outcomes.some(({ name, pass }) => name === "dzialki-egib" && pass)) await step("dzialki-pdf", async () => {
    await evaluate("document.getElementById('dzialki-pdf-add-parcel').click()");
    await check("!!document.getElementById('dzialki-pdf-remove-parcel-0')");
    await evaluate("document.getElementById('dzialki-pdf-save').click()");
    const file = "raport-nieruchomosc-" + new Date().toISOString().slice(0, 10) + ".pdf";
    return { pdfBytes: await readPdf(file) };
  });
  const sample = await step("rcn-wfs", async () => {
    rcnRows = await evaluate(`(async () => {
      const res = await fetch(${JSON.stringify(wfs.href)}, { signal: AbortSignal.timeout(16000) });
      if (!res.ok) throw new Error("WFS HTTP " + res.status);
      const xml = new DOMParser().parseFromString(await res.text(), "text/xml");
      const rows = [...xml.getElementsByTagNameNS("*", "lokale")];
      return rows.map((row, index) => {
        const children = [...row.children];
        const value = (field) => children.find((node) => node.localName === field)?.textContent.trim() ?? "";
        const area = Number(value("LOK_POW_UZYT").replace(",", "."));
        const price = Number(value("LOK_CENA_BRUTTO").replace(",", "."));
        const date = value("DOK_DATA").match(/\\d{4}-\\d{2}-\\d{2}/)?.[0] ?? "";
        const floor = value("LOK_NR_KOND") || null;
        return { transaction_id: "sample-" + index, city: "Olsztyn", layer: "lokale", date, area, price,
          lok_cena_brutto: price, price_source: "lok_cena_brutto", price_m2: price / area, function: value("LOK_FUNKCJA"), floor };
      }).filter(({ area, price }) => area > 0 && price > 0);
    })()`, 20000);
    assert.ok(rcnRows?.length >= 3, "WFS nie zwrócił co najmniej trzech lokali z ceną i powierzchnią.");
    return { records: rcnRows.length, dated: rcnRows.filter(({ date }) => date).length };
  });
  if (sample) await step("rcn-statystyki", async () => {
    await start();
    await city();
    await evaluate("id('form').requestSubmit()");
    await check("id('selection').textContent.includes('Olsztyn') && location.hash.includes('ctx=')");
    await evaluate("go('rcn')");
    await check("rcn('status')?.textContent.includes('Wybrano moduł: Lokale') && rcn('city').value === 'Olsztyn'");
    await evaluate("rcn('exclude_outliers').checked = false, rcn('function').value = '', rcn('searchBtn').click()");
    await check("rcn('status').textContent.includes('W statystykach ceny/m²:')");
    const status = await evaluate("rcn('status').textContent");
    assert.match(status, new RegExp("W statystykach ceny/m²: " + searchedRows.length + "\\."));
    if (!searchedRows.length) return { records: 0, excludedUndated: rcnRows.filter(({ date }) => !date).length };
    const rates = searchedRows.map(({ price_m2 }) => price_m2);
    const stats = {
      "Min cena/m²": Math.round(Math.min(...rates)),
      "Max cena/m²": Math.round(Math.max(...rates)),
      "Średnia cena/m²": Math.round(rates.reduce((sum, rate) => sum + rate, 0) / rates.length),
    };
    const displayed = await evaluate(`Object.fromEntries([...rcn('stats').querySelectorAll('.card')].map((card) =>
      [card.querySelector('.label').textContent, Number(card.querySelector('.value').textContent.replace(/[^0-9]/g, ''))]))`);
    for (const [label, value] of Object.entries(stats)) assert.equal(displayed[label], value, label);
    return { records: searchedRows.length, stats };
  });
  if (errors.length || outcomes.some(({ pass }) => !pass)) process.exitCode = 1;
} finally {
  await writeFile(join(output, "result.json"), JSON.stringify({ outcomes, errors, publicGets: Object.fromEntries(sent) }, null, 2));
  console.log("Wyniki odbioru: " + output);
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  await budget.close();
}
