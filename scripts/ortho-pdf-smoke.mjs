import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { encodeContext } from "../app/js/context.js";
import { ORTHO_WMS } from "../app/js/location/imagery.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [browserArg, mode = "fixture", place = "Ruciane-Nida"] = process.argv.slice(2);
assert.ok(browserArg && ["baseline", "fixture", "live"].includes(mode) && ["Ruciane-Nida", "Olsztyn"].includes(place),
  'Użycie: node scripts/ortho-pdf-smoke.mjs "<Edge>" [baseline|fixture|live] [Ruciane-Nida|Olsztyn]');
const parent = resolve(".local-results/ortho-pdf");
await mkdir(parent, { recursive: true });
const out = await mkdtemp(join(parent, mode + "-"));
const budget = await openSmokeBudget(join(parent, "budget.json"), "ortho-pdf");
assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet przeglądarki");
const app = createStaticServer({ cspMode: "report-only" });
app.listen(0, "127.0.0.1");
await once(app, "listening");
const origin = "http://127.0.0.1:" + app.address().port;
const [lat, lon] = place === "Olsztyn" ? [53.778, 20.48] : [53.6487, 21.5651];
const context = encodeContext({ version: "1", source: "start", kind: "punkt", match: "exact",
  point: { lat, lon, crs: "EPSG:4326" } }).encoded;
assert.ok(context);
const profile = join(out, "profile");
const child = spawn(chooseBrowserPath({ explicitPath: browserArg }), buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const publicRequests = [], publicResponses = [], exportRequests = [];
let phase = "map";
let rejectTile = null;
let browser, page;
let canvasChecks = null;

function isHd(url) {
  return url.origin + url.pathname === ORTHO_WMS + "HighResolution"
    && url.searchParams.get("REQUEST") === "GetMap"
    && url.searchParams.get("SRS") === "EPSG:3857" && url.searchParams.get("LAYERS") === "Raster";
}

function image(fill) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'
    + '<rect width="256" height="256" fill="' + fill + '"/></svg>';
}

async function handle({ requestId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  const reply = (body, contentType) => page.command("Fetch.fulfillRequest", {
    requestId, responseCode: 200, body: Buffer.from(body).toString("base64"),
    responseHeaders: [
      { name: "Content-Type", value: contentType }, { name: "Access-Control-Allow-Origin", value: "*" },
      { name: "Cache-Control", value: "no-store" },
    ],
  });
  const fail = () => page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  if (request.method !== "GET") return fail();
  if (isHd(url)) {
    if (phase === "snapshot") exportRequests.push(url.href);
    if (mode === "live") {
      if (publicRequests.length >= 36 || !await budget.reserveRequest(url.href)) return fail();
      publicRequests.push(url.href);
      return page.command("Fetch.continueRequest", { requestId });
    }
    if (phase === "snapshot" && url.href === rejectTile) return fail();
    return reply(image("#3d8464"), "image/svg+xml");
  }
  if (url.pathname === "/api/wfs") return reply('{"features":[]}', "application/json");
  if (request.headers.Accept?.includes("image/") || request.headers.accept?.includes("image/")) {
    return reply(image("#d2d6d4"), "image/svg+xml");
  }
  return reply('{"ok":true}', "application/json");
}

async function evaluate(expression, awaitPromise = false) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: '(()=>{const q=s=>document.querySelector(s); const el=id=>document.getElementById("dzialki-"+id); return (' + expression + ');})()',
    returnByValue: true, awaitPromise,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function check(expression, ms = 10000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await evaluate(expression);
    if (value) return value;
    if (Date.now() >= deadline) throw new Error("Nie spełniono: " + expression);
    await delay(110);
  }
}

async function writeMap(name) {
  const clip = await evaluate("(()=>{const {x,y,width,height}=q('.dzialki-map').getBoundingClientRect();return {x,y,width,height,scale:1};})()");
  const shot = await page.command("Page.captureScreenshot", { format: "png", clip });
  await writeFile(join(out, name), Buffer.from(shot.data, "base64"));
}

async function verifyCanvas() {
  const { captureReportMap } = await import("/js/modules/dzialki/report-snapshot.js");
  const { HD_ORTHO_LAYER_CLASS } = await import("/js/location/imagery.js");
  const frame = document.createElement("section");
  frame.style.cssText = "position:fixed;left:0;top:0;width:80px;height:40px;background:#e5edf0";
  const pane = document.createElement("div");
  pane.className = "leaflet-pane leaflet-tile-pane";
  const layer = document.createElement("div");
  layer.className = HD_ORTHO_LAYER_CLASS;
  pane.append(layer);
  frame.append(pane);
  document.body.append(frame);
  function tile(x) {
    const canvas = document.createElement("canvas");
    canvas.className = "leaflet-tile leaflet-tile-loaded";
    canvas.width = canvas.height = 40;
    canvas.style.cssText = "position:absolute;left:" + x + "px;top:0;width:40px;height:40px;opacity:0";
    layer.append(canvas);
    return canvas.getContext("2d");
  }
  try {
    const visible = tile(0);
    visible.fillStyle = "#3d8464";
    visible.fillRect(0, 0, 40, 40);
    tile(40);
    const saved = await captureReportMap(frame, new AbortController().signal);
    const pixels = document.createElement("canvas").getContext("2d");
    const result = new Image();
    result.src = saved.image;
    await result.decode();
    pixels.drawImage(result, 0, 0);
    const ratio = saved.width / 80;
    const faded = [...pixels.getImageData(20 * ratio, 20 * ratio, 1, 1).data].join(",");
    const blank = [...pixels.getImageData(60 * ratio, 20 * ratio, 1, 1).data].join(",");
    return { faded, blank, warnings: saved.notices };
  } finally { frame.remove(); }
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") void handle(params).catch(() => page.command("Fetch.failRequest", {
      requestId: params.requestId, errorReason: "BlockedByClient",
    }).catch(() => {}));
    if (method === "Network.responseReceived" && isHd(new URL(params.response.url))) {
      const cors = Object.entries(params.response.headers).find(([name]) => name.toLowerCase() === "access-control-allow-origin");
      publicResponses.push({ status: params.response.status, mime: params.response.mimeType, cors: cors?.[1] ?? null });
    }
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Network.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1240, height: 850, deviceScaleFactor: 1, mobile: false });
  await browser.command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: out });
  await page.command("Page.navigate", { url: origin + "/#/dzialki?ctx=" + context });
  await check("q('.dzialki-map.leaflet-container') && !el('pdf-add-map')?.disabled");
  await evaluate("(()=>{for(const id of ['layer-numbers','layer-parcels']){const field=el(id);if(field?.checked)field.click();} "
    + "const zoom=q('.dzialki-zoom-row input');zoom.value=19;zoom.dispatchEvent(new Event('input'));q('[data-base-layer=high]').click();return true;})()");
  const visibleTiles = "(()=>{const map=q('.dzialki-map'),r=map.getBoundingClientRect();"
    + "return [...map.querySelectorAll('img.leaflet-tile[src*=\"/WMS/HighResolution?\"]')].filter(i=>{const b=i.getBoundingClientRect();"
    + "return b.right>r.left&&b.bottom>r.top&&b.left<r.right&&b.top<r.bottom;});})()";
  const tiles = await check("(()=>{const a=" + visibleTiles + ";return a.length>1&&a.every(i=>i.complete&&i.naturalWidth>1"
    + "&&i.classList.contains('leaflet-tile-loaded')&&getComputedStyle(i).opacity==='1')"
    + "&&a.map(i=>({url:i.src,cors:i.crossOrigin}));})()", 55000);
  let imageTiles;
  if (mode !== "baseline") {
    canvasChecks = await evaluate("(" + verifyCanvas.toString() + ")()", true);
    assert.deepEqual(canvasChecks, { faded: "61,132,100,255", blank: "229,237,240,255",
      warnings: ["Ortofotomapa GUGiK HD – kafelki bez obrazu: 1."] });
    imageTiles = await evaluate("(()=>{const probe=document.createElement('canvas').getContext('2d',{willReadFrequently:true});"
      + "return (" + visibleTiles + ").filter(i=>{probe.canvas.width=i.naturalWidth;probe.canvas.height=i.naturalHeight;"
      + "probe.drawImage(i,0,0);const {data}=probe.getImageData(0,0,i.naturalWidth,i.naturalHeight);"
      + "for(let p=3;p<data.length;p+=4) if(data[p])return true;return false;}).length;})()");
  }
  await writeMap("mapa.png");
  rejectTile = tiles[0].url;
  phase = "snapshot";
  // A loaded tile can still have transitional opacity in Leaflet when a frame is delayed.
  if (mode === "fixture") await evaluate("(" + visibleTiles + ")[0].style.opacity='0'");
  await evaluate("el('pdf-add-map').click()");
  const snapshot = await check("q('#dzialki-pdf-snapshots li button') && el('pdf-status').textContent", 50000);
  const partial = await evaluate("q('#dzialki-pdf-snapshots li').textContent.includes('niepełny')");
  await evaluate("el('pdf-save').click()");
  await check("el('pdf-status').textContent.includes('PDF gotowy')");
  let pdf;
  for (let i = 0; i < 80 && !pdf; i++) {
    pdf = (await readdir(out)).find(name => name.endsWith(".pdf"));
    if (!pdf) await delay(100);
  }
  assert.ok(pdf, "PDF nie został pobrany");
  const result = { mode, place, visibleOnMap: tiles.length, corsOnMap: tiles.map(tile => tile.cors),
    requestsDuringSnapshot: exportRequests.length, initialPublicRequests: publicRequests.length - (mode === "live" ? exportRequests.length : 0),
    imageTiles, partial, snapshot, canvasChecks, publicResponses, pdf };
  await writeFile(join(out, "result.json"), JSON.stringify(result, null, 2));
  if (mode === "baseline") {
    assert.ok(tiles.every(tile => tile.cors === null) && exportRequests.includes(rejectTile) && partial, JSON.stringify(result));
  } else {
    assert.ok(tiles.every(tile => tile.cors === "anonymous"), JSON.stringify(result));
    assert.equal(exportRequests.length, 0, "Zapis ponownie odpytuje GUGiK");
    assert.equal(partial, imageTiles !== tiles.length, snapshot);
    if (mode === "live" && place === "Olsztyn") assert.equal(imageTiles, tiles.length, "Niepełny obraz zdjęcia w Olsztynie");
    if (mode === "fixture") assert.equal(imageTiles, tiles.length);
  }
  console.log("PASS " + mode + " " + place + " " + JSON.stringify(result) + "\n" + out);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  app.close();
  await budget.close();
}
