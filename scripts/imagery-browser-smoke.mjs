import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { ESRI_MAP, ORTHO_INDEX, ORTHO_WMS, STANDARD_ORTHO_WMTS } from "../app/js/location/imagery.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, browserFlag, browserArg, ...flags] = process.argv.slice(2);
const liveFlag = flags[0] === "--live";
const remaining = liveFlag ? flags.slice(1) : flags;
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserArg
  && (!remaining.length || remaining.length === 2 && remaining[0] === "--task" && remaining[1]),
  'Użycie: node scripts/imagery-browser-smoke.mjs --headed --browser "ścieżka do Edge" [--live] [--task nazwa]');
const task = remaining[1] ?? "m4b4-imagery";
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const artifacts = resolve(".local-results", "m4b4-imagery");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "edge-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
if (!await budget.reserveLaunch()) {
  await budget.close();
  throw new Error("Wyczerpano budżet pełnych testów M4b.4.");
}
const profile = join(output, "profile");
const browserProcess = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const context = {
  version: "2", source: "start", kind: "miejscowosc", match: "exact",
  voivodeship: { code: "28", name: "warmińsko-mazurskie" },
  powiat: { code: "2862", name: "Olsztyn" },
  gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 },
  place: { simc7: "0964465", name: "Olsztyn", terc7: "2862011" },
  point: { lat: 53.778, lon: 20.48, crs: "EPSG:4326", role: "place" },
};
const encoded = encodeContext(context).encoded;
assert.ok(encoded);
const external = [];
const observed = [];
const errors = [];
let live = Boolean(liveFlag);
let highSent = 0;
let phase = "dzialki";
let browser;
let page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const q = (selector) => document.querySelector(selector);
      const rcn = (selector) => q("[data-rcn]")?.shadowRoot?.querySelector(selector);
      const go = (route) => q('[data-module-link="' + route + '"]').click();
      const radio = (id) => q('[data-base-layer="' + id + '"]');
      return (${expression});
    })()`, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}
async function capture(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}
async function check(expression) {
  for (let n = 0; n < 400; n += 1) {
    if (await evaluate(expression)) return;
    await delay(65);
  }
  await capture("blad");
  throw new Error(expression + " · " + await evaluate("q('.imagery-info [role=status]')?.textContent ?? ''"));
}
async function fulfill(requestId, body, contentType = "application/json") {
  return page.command("Fetch.fulfillRequest", {
    requestId, responseCode: 200, body: Buffer.from(body).toString("base64"),
    responseHeaders: [{ name: "Content-Type", value: contentType }, { name: "Access-Control-Allow-Origin", value: "*" }],
  });
}
async function handle({ requestId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  assert.equal(request.method, "GET");
  const endpoint = url.origin + url.pathname;
  const op = url.searchParams.get("REQUEST");
  const isHigh = endpoint === ORTHO_WMS + "HighResolution" && op === "GetMap";
  const isStandard = endpoint === STANDARD_ORTHO_WMTS && op === "GetTile";
  const isIndex = endpoint === ORTHO_INDEX && ["GetCapabilities", "GetFeatureInfo"].includes(op);
  const isEsri = endpoint === ESRI_MAP + "/identify";
  if (isHigh || isStandard || isIndex || isEsri) observed.push({ phase, url: url.href });
  if (live && phase === "dzialki" && ((isHigh && highSent < 28) || isIndex || isEsri)) {
    if (isHigh) highSent += 1;
    assert.ok(await budget.reserveRequest(url.href), "Limit publicznego ruchu mapowego.");
    external.push(url.href);
    return page.command("Fetch.continueRequest", { requestId });
  }
  if (isIndex && op === "GetCapabilities") return fulfill(requestId,
    "<WMT_MS_Capabilities><Name>SkorowidzeOrtofotomapy2026</Name><Name>SkorowidzeOrtofotomapyStarsze</Name></WMT_MS_Capabilities>", "text/xml");
  if (isIndex) return fulfill(requestId,
    'skorDo5cm.push({aktualnosc:"2025-08-14", wielkoscPiksela:"0.05", kolor:"RGB"}); skorDo5cm.push({aktualnosc:"2024-07-06", wielkoscPiksela:"0.25", kolor:"RGB"});', "text/html");
  if (isEsri) return fulfill(requestId, JSON.stringify({ results: [{ layerId: 10, attributes: { SRC_DATE: "20250425", SRC_RES: ".34" } }] }));
  if (url.hostname === "services.gugik.gov.pl" && url.pathname === "/uug/") {
    return fulfill(requestId, '{"results":{"1":{"simc":"0964465","city":"Olsztyn","x":"597300","y":"657800"}}}');
  }
  if (Object.values(BACKENDS).some((backend) => url.origin === backend.baseUrl && url.pathname === backend.healthPath)) {
    return fulfill(requestId, '{"ok":true}');
  }
  if (url.origin === BACKENDS.Dzialki.baseUrl && url.pathname === "/api/wfs") return fulfill(requestId, '{"features":[]}');
  if (request.headers.Accept?.includes("image/") || request.headers.accept?.includes("image/")) {
    const transparent = url.hostname === "integracja.gugik.gov.pl";
    return fulfill(requestId, '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="' + (transparent ? 'none' : '#e2eee8') + '"/></svg>', "image/svg+xml");
  }
  errors.push("Nieoczekiwane żądanie: " + url.host + url.pathname);
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

try {
  const { port, version } = await waitForDebugger(profile, browserProcess);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") void handle(params).catch((error) => {
      if (!/invalid interceptionid|invalid requestid|invalid request id/i.test(error.message)) errors.push(error.message);
      void page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }).catch(() => {});
    });
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/#/dzialki?ctx=" + encoded });
  await check("radio('high') && q('[data-dzialki-map].leaflet-container')");
  await evaluate("(() => { const zoom = q('.dzialki-zoom-row input'); zoom.value = 18; zoom.dispatchEvent(new Event('input')); radio('high').click(); })()");
  await check("radio('high').checked && !q('.imagery-info button').disabled && q('img.leaflet-tile-loaded[src*=HighResolution]')");
  if (live) await check("Array.from(document.querySelectorAll('img.leaflet-tile[src*=HighResolution]')).every(tile => tile.complete)");
  await evaluate("q('.imagery-info button').click()");
  await check("!q('.imagery-info ul').hidden && q('.imagery-info ul').textContent.includes('piksel źródłowy 5 cm')");
  assert.match(await evaluate("q('.imagery-info [role=status]').textContent"), /Najnowsza znaleziona data.*GUGiK HD/);
  assert.doesNotMatch(await evaluate("q('.imagery-info ul').textContent"), /usługa metadanych niedostępna/);
  assert.match(await evaluate("q('.imagery-info a').href"), /SkorowidzeWgAktualnosci\?SERVICE=WMS/);
  await evaluate("q('.imagery-info button').scrollIntoView({block:'nearest'})");
  await capture(live ? "dzialki-gugik-live" : "dzialki-gugik");
  await evaluate("q('.imagery-info ul').scrollIntoView({block:'center'})");
  await capture("dzialki-daty");
  live = false;
  await evaluate("radio('current').click()");
  await check("radio('current').checked && q('.imagery-info ul').hidden && q('img[src*=StandardResolution]')");
  await evaluate("radio('archive').click()");
  await check("radio('archive').checked && q('.imagery-info').hidden && !q('.dzialki-archive-controls').hidden");
  await evaluate("radio('esri').click()");
  await check("radio('esri').checked && q('img[src*=\"World_Imagery\"]')");
  phase = "start";
  await evaluate("go('start')");
  await check("q('#start-map .leaflet-control-layers') && q('#start-map .leaflet-control-layers').textContent.includes('wysoka rozdzielczość')");
  await evaluate("Array.from(document.querySelectorAll('#start-map .leaflet-control-layers label')).find((node) => node.textContent.includes('wysoka rozdzielczość')).querySelector('input').click()");
  await check("q('#start-map img[src*=HighResolution]')");
  phase = "rcn";
  await evaluate("go('rcn')");
  await check("rcn('[data-imagery-base=high]')");
  await evaluate("rcn('[data-imagery-base=high]').click()");
  await check("rcn('[data-imagery-base=high]').getAttribute('aria-pressed') === 'true' && rcn('img[src*=HighResolution]')");
  phase = "podobne";
  await evaluate("go('podobne')");
  await check("q('[data-podobne] [data-part=current]') && q('[data-podobne] .leaflet-container')");
  await evaluate("q('[data-podobne] [data-part=current]').click()");
  await check("q('[data-podobne] [data-part=current]').getAttribute('aria-pressed') === 'true' && q('[data-podobne] img[src*=StandardResolution]')");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.command("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await evaluate("q('[data-podobne] [data-part=current]').scrollIntoView({block:'center'})");
  await capture("podobne-mobile");
  for (const item of observed.filter(({ url }) => url.includes("REQUEST=GetMap"))) {
    const query = new URL(item.url).searchParams;
    assert.equal(query.get("LAYERS"), "Raster");
    assert.equal(query.get("SRS"), "EPSG:3857");
    assert.equal(query.get("VERSION"), "1.1.1");
    assert.equal(query.get("TIME"), null);
  }
  assert.deepEqual(new Set(observed.filter(({ url }) => url.includes("REQUEST=GetMap")).map(({ phase }) => phase)),
    new Set(["dzialki", "start", "rcn", "podobne"]));
  assert.deepEqual(errors, []);
  await writeFile(join(output, "result.json"), JSON.stringify({ observed, external }, null, 2));
  console.log("PASS podkłady i metadane. Publiczne GET: " + external.length + ". " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) browserProcess.kill();
  server.close();
  await budget.close();
}
