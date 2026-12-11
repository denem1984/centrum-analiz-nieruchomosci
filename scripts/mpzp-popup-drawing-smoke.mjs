import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { CdpConnection, buildBrowserLaunchArgs, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { planningSmokeFixture } from "./planning-smoke-fixtures.mjs";
import { createStaticServer } from "./serve.mjs";
import { mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";

const [browserPath, output = ".local-results/mpzp-popup-drawing", publicData] = process.argv.slice(2);
assert.ok(browserPath, 'Użycie: node scripts/mpzp-popup-drawing-smoke.mjs "<Edge>" [katalog-wyników] [lokalne-geometry.json]');
const parent = resolve(output);
await mkdir(parent, { recursive: true });
const out = await mkdtemp(join(parent, "edge-"));
const budget = await openSmokeBudget(join(parent, "budget.json"), "mpzp-popup-drawing");
assert.ok(await budget.reserveLaunch());
const fake = { type: "Polygon", coordinates: [[[16.7375,53.1498],[16.7395,53.1498],[16.7395,53.1518],[16.7375,53.1518],[16.7375,53.1498]]] };
const geometry = publicData ? JSON.parse(await readFile(publicData, "utf8")).geometry : fake;
const source = { endpoint: "https://mpzp.igeomap.pl/cgi-bin/281803", layers: ["app.RysunkiAktuPlanowania.MPZP"], crs: "EPSG:4326" };
const drawing = mpzpDrawing(geometry, source);
const server = createStaticServer({ cspMode: "report-only" });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(out, "profile");
const child = spawn(chooseBrowserPath({ explicitPath: browserPath }), buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const fixturePage = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/vendor/dzialki/leaflet-1.9.4/leaflet.css">'
  + '<link rel="stylesheet" href="/css/modules/map-layout.css"><link rel="stylesheet" href="/css/modules/dzialki.css">'
  + '<div id="map" style="width:900px;height:660px;background:#dce7e7"></div><script src="/vendor/dzialki/leaflet-1.9.4/leaflet.js"></script>';
let browser, page, requests = 0;
async function evaluate(expression, awaitPromise = false) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
  return result.value;
}
async function waitFor(expression) {
  for (let i = 0; i < 160; i++) {
    if (await evaluate(expression)) return;
    await delay(80);
  }
  throw new Error("Nie spełniono: " + expression);
}
async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(out, name), Buffer.from(data, "base64"));
}
try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  const reply = (requestId, body, type) => page.command("Fetch.fulfillRequest", {
    requestId, responseCode: 200, responseHeaders: [
      { name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "*" },
    ], body: Buffer.from(body).toString("base64"),
  });
  page.onEvent = async ({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    try {
      if (request.url === origin + "/fixture") return await reply(requestId, fixturePage, "text/html; charset=utf-8");
      if (new URL(request.url).origin === origin) return await page.command("Fetch.continueRequest", { requestId });
      if (request.method === "GET" && request.url === drawing.url) {
        requests++;
        if (publicData && await budget.reserveRequest(drawing.url)) return await page.command("Fetch.continueRequest", { requestId });
        return await page.command("Fetch.fulfillRequest", { requestId, ...planningSmokeFixture(request.url) });
      }
      return await page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    } catch { /* The tab can close with a pending request. */ }
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/fixture" });
  await waitFor("typeof L !== 'undefined'");
  const payload = JSON.stringify({ geometry, drawingSource: source, plans: [{ tytul: "Plan testowy" }] });
  await evaluate('(async()=>{const {renderMpzp}=await import("/js/modules/dzialki/planning-popup.js");'
    + 'const {mapPopupOptions,fitOpenMapPopup}=await import("/js/location/map-popup.js");'
    + 'const map=L.map("map").setView([53,17],16);fitOpenMapPopup(map);const data=' + payload + ';'
    + 'const root=document.createElement("section");root.className="dzialki-planning-popup";'
    + 'const show=(d)=>{root.replaceChildren();renderMpzp(document,root,d); return root.textContent;};'
    + 'window.mpzpPreview=()=>show(data);const summary=show({...data,plans:[{tytul:"Plan testowy",zone:"3U – Usługi"}],'
    + 'mpzp:{strefy:[{etykieta:"4MN",opis:"Mieszkania"},{etykieta:"1KD",opis:"Droga"}]}});'
    + 'L.popup(mapPopupOptions(map)).setContent(root).setLatLng([53,17]).openOn(map);return summary;})()', true);
  const symbols = await evaluate('document.querySelector(".dzialki-planning-popup").textContent');
  for (const symbol of ["3U", "4MN", "1KD"]) assert.ok(symbols.includes(symbol) && symbols.indexOf(symbol) < symbols.indexOf("Plan testowy"));
  assert.equal(await evaluate('!!document.querySelector(".dzialki-mpzp-drawing")'), false);
  await delay(250);
  await screenshot("01-oznaczenia.png");
  await evaluate("window.mpzpPreview()");
  assert.equal(requests, 0);
  assert.match(await evaluate('document.querySelector(".dzialki-planning-popup").textContent'), /Źródło nie zwróciło oznaczenia/);
  await evaluate('document.querySelector(".dzialki-mpzp-drawing summary").click()');
  await waitFor('Boolean(document.querySelector(".dzialki-mpzp-drawing-view img")?.naturalWidth)');
  assert.equal(requests, 1);
  assert.equal(await evaluate('document.querySelector(".dzialki-mpzp-drawing-view path").getAttribute("d")'), drawing.outline);
  await waitFor('(()=>{const popup=document.querySelector(".leaflet-popup"),map=document.querySelector("#map");'
    + 'return popup.getBoundingClientRect().top>=map.getBoundingClientRect().top+7;})()');
  await screenshot("02-rysunek-i-obrys.png");
  await writeFile(join(out, "wynik.json"), JSON.stringify({ symbols, drawing: drawing.url, requests, publicRaster: Boolean(publicData) }, null, 2));
  console.log("PASS symbole przed uchwałą, rysunek i obrys, jeden odczyt na żądanie. " + out);
} finally {
  await budget.close();
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
