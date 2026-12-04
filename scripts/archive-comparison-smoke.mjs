import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { encodeContext } from "../app/js/context.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, browserFlag, browserPathArg, mode] = process.argv.slice(2);
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserPathArg && (!mode || mode === "--live"),
  'Użycie: node scripts/archive-comparison-smoke.mjs --headed --browser "ścieżka do Edge" [--live]');
const live = mode === "--live";
const task = "porownanie-kafelki";
const parent = resolve(".local-results", task);
await mkdir(parent, { recursive: true });
const out = await mkdtemp(join(parent, "run-"));
const profile = join(out, "profile");
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet uruchomień przeglądarki");
const child = spawn(chooseBrowserPath({ explicitPath: browserPathArg }), buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const point = { lat: 53.778, lon: 20.48, crs: "EPSG:4326", role: "place" };
const context = encodeContext({ version: "2", kind: "miejscowosc", source: "start", match: "exact", point,
  voivodeship: { code: "28", name: "warmińsko-mazurskie" },
  powiat: { code: "2862", name: "Olsztyn" },
  gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 }, place: { simc7: "0964465", name: "Olsztyn" },
}).encoded;
assert.ok(context);
const sent = new Map([["2004-12-01", 0], ["2023-12-01", 0]]);
const layers = new Map([["StandardResolutionTime", "Raster"], ["HighResolutionTime", "Image"]]);
const requests = new Set();
const attemptCounts = new Map();
let hungFixtureUrl, faultFixtureUrl;
const visibleImages = new Map();
const responses = new Map();
const errors = [];
let browser, page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function waitFor(expression, description = expression) {
  for (let i = 0; i < (live ? 330 : 240); i += 1) {
    if (await evaluate(expression)) return;
    await sleep(70);
  }
  await screenshot("blad");
  assert.fail(description + " · " + JSON.stringify({ sent: [...sent], responses: [...responses], hungFixture: attemptCounts.get(hungFixtureUrl), faultFixture: attemptCounts.get(faultFixtureUrl) }));
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(out, name + ".png"), Buffer.from(data, "base64"));
  return "data:image/png;base64," + data;
}

async function serve(params) {
  const { request, requestId, resourceType } = params;
  const url = new URL(request.url);
  if (request.method === "GET" && url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  const fulfill = (content, mime) => page.command("Fetch.fulfillRequest", {
    requestId, responseCode: 200, body: Buffer.from(content).toString("base64"),
    responseHeaders: [{ name: "Content-Type", value: mime }, { name: "Access-Control-Allow-Origin", value: "*" }],
  });
  const source = /^\/wss\/service\/PZGIK\/ORTO\/WMS\/(StandardResolutionTime|HighResolutionTime)$/.exec(url.pathname)?.[1];
  if (source && url.origin === "https://mapy.geoportal.gov.pl" && request.method === "GET") {
    const q = url.searchParams, time = q.get("time"), bbox = q.get("bbox");
    const isStandard = source === "StandardResolutionTime";
    assert.match(bbox ?? "", /^-?\d+(?:\.\d+)?(?:,-?\d+(?:\.\d+)?){3}$/);
    assert.equal(url.href, url.origin + url.pathname + "?" + new URLSearchParams({
      service: "WMS", request: "GetMap", layers: layers.get(source), styles: "default",
      format: "image/png", transparent: "true", version: "1.3.0", time,
      width: "256", height: "256", crs: "EPSG:3857",
    }) + "&bbox=" + bbox);
    assert.equal(isStandard, Number(time.slice(0, 4)) < 2012);
    requests.add(url.href);
    const attempt = (attemptCounts.get(url.href) ?? 0) + 1;
    attemptCounts.set(url.href, attempt);
    if (live) {
      if (sent.has(time) && sent.get(time) < 22 && await budget.reserveRequest(url.href)) {
        sent.set(time, sent.get(time) + 1);
        return page.command("Fetch.continueRequest", { requestId });
      }
      return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    }
    if (time === "2005-12-01") {
      hungFixtureUrl ??= url.href;
      if (url.href === hungFixtureUrl && attempt === 1) return;
    }
    if (time === "2024-12-01") {
      faultFixtureUrl ??= url.href;
      if (url.href === faultFixtureUrl && attempt < 3) {
        return page.command("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" });
      }
    }
    return fulfill(svg(isStandard ? "#a27e5c" : "#376b62"), "image/svg+xml");
  }
  if (request.method === "GET" && resourceType === "Image") return fulfill(svg(), "image/svg+xml");
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

function svg(color) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'
    + (color ? '<rect width="256" height="256" fill="' + color + '"/>' : "") + "</svg>";
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.text);
    if (method === "Network.responseReceived" && requests.has(params.response.url)) {
      const source = new URL(params.response.url).pathname.split("/").at(-1);
      const key = source + " " + params.response.status;
      responses.set(key, (responses.get(key) ?? 0) + 1);
    }
    if (method === "Network.responseReceived" && params.response.status === 200 && params.response.mimeType === "image/png") {
      visibleImages.set(params.requestId, params.response.url);
    }
    if (method === "Network.loadingFinished" && visibleImages.has(params.requestId) && params.encodedDataLength > 5000) {
      visibleImages.set(visibleImages.get(params.requestId), params.encodedDataLength);
    }
    if (method === "Fetch.requestPaused") void serve(params).catch(async (error) => {
      if (!/invalid interceptionid|invalid requestid|invalid request id/i.test(error.message)) errors.push(error.message);
      await page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }).catch(() => {});
    });
  };
  await page.command("Page.enable");
  await page.command("Network.enable");
  await page.command("Runtime.enable");
  await page.command("Emulation.setDeviceMetricsOverride", { width: live ? 980 : 1120, height: live ? 730 : 900, deviceScaleFactor: 1, mobile: false });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.navigate", { url: origin + "/#/start?ctx=" + encodeURIComponent(context) });
  await waitFor("window.L?.Map && document.querySelector('#start-map.leaflet-container')");
  await evaluate(`L.Map.addInitHook(function () {
    if (this.getContainer().hasAttribute("data-dzialki-map")) window.parcelMap = this;
  }), document.querySelector('[data-module-link=dzialki]').click(), true`);
  await waitFor("window.parcelMap && document.querySelector('.dzialki-map-status').hidden");
  await evaluate("parcelMap.setView([53.778,20.48],16,{animate:false}), document.querySelector('.dzialki-map-frame').scrollIntoView(), true");
  const change = (id, value) => evaluate(`(() => {
    const select = document.getElementById(${JSON.stringify(id)});
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change'));
  })()`);
  await change("dzialki-archive-year-left", "2004");
  await change("dzialki-archive-year-right", "2023");
  await evaluate(`document.querySelector('[data-base-layer=archive]').click(),
    document.getElementById('dzialki-archive-compare').click(), true`);
  await evaluate(`(() => {
    const sidebar = document.querySelector(".dzialki-controls");
    const years = document.getElementById("dzialki-archive-compare-years");
    sidebar.scrollTop += years.getBoundingClientRect().top - sidebar.getBoundingClientRect().top - 100;
  })()`);
  const tileSrc = (side) => `Array.from(document.querySelectorAll('[data-archive-side=${side}] img.leaflet-tile-loaded'), img => img.src)`;
  for (const [side, time] of [["left", "2004-12-01"], ["right", "2023-12-01"]]) {
    await waitFor(`${tileSrc(side)}.some(src => src.includes('${time}'))`);
    if (live) {
      const urls = await evaluate(tileSrc(side));
      assert.ok(urls.some(src => visibleImages.get(src) > 5000), side + ": brak rzeczywistego obrazu");
    }
  }
  if (!live) {
    await waitFor("Array.from(document.querySelectorAll('#dzialki-archive-compare-years [data-archive-status]')).every(node => node.textContent.includes('Pokrycie zależy'))");
    const coverage = await evaluate(`(() => {
      const map = document.querySelector(".dzialki-map");
      const bounds = map.getBoundingClientRect();
      const split = bounds.left + bounds.width * Number(map.dataset.archiveSplit);
      const tiles = Array.from(map.querySelectorAll("[data-archive-side] .leaflet-tile"));
      return tiles.map(tile => {
        const side = tile.closest("[data-archive-side]").dataset.archiveSide;
        const tileBounds = tile.getBoundingClientRect();
        const left = side === "left" ? bounds.left : split;
        const right = side === "right" ? bounds.right : split;
        return {
          requested: tile.hasAttribute("src"),
          visible: tileBounds.left < right && tileBounds.right > left && tileBounds.top < bounds.bottom && tileBounds.bottom > bounds.top,
        };
      });
    })()`);
    assert.ok(coverage.some(({ visible }) => !visible));
    assert.ok(coverage.every(({ requested, visible }) => requested === visible), "Zażądano tylko widocznych kafelków");
  }
  const initialUnique = [...requests].filter(value => /time=(2004|2023)-12-01/.test(value)).length;
  assert.ok(initialUnique < 24, "Nie pobrano całej siatki kafelków obu połówek");
  const input = "document.querySelector('.dzialki-archive-compare-map input')";
  const line = "document.querySelector('.dzialki-archive-compare-divider')";
  const box = await evaluate(`(() => {
    const box = ${input}.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
  })()`);
  await page.command("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", buttons: 1, clickCount: 1 });
  await page.command("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x + box.width * .2, y: box.y, button: "left", buttons: 1 });
  await page.command("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x + box.width * .2, y: box.y, button: "left", clickCount: 1 });
  await waitFor(`Number(${input}.value) > 65`, "Separator reaguje na przeciąganie");
  const split = await evaluate(`Number(${input}.value)`);
  const seam = await evaluate(`parseFloat(${line}.style.left)`);
  assert.ok(Math.abs(seam - box.width * .7) < 9);
  await evaluate(`${input}.focus(), true`);
  await page.command("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await page.command("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await waitFor(`Number(${input}.value) === ${split - 1}`, "Separator reaguje na strzałkę");
  if (!live) {
    await evaluate("parcelMap.panBy([61,34], {animate:false}), parcelMap.setZoom(17.1, {animate:false}), true");
    await waitFor(`${tileSrc("left")}.length > 0 && ${tileSrc("right")}.length > 0`);
    await sleep(450);
    await screenshot("porownanie-po-przesunieciu");
    const pixels = await evaluate(`(async () => {
      const { captureReportMap } = await import("/js/modules/dzialki/report-snapshot.js");
      const map = document.querySelector(".dzialki-map");
      const split = Number(map.dataset.archiveSplit);
      const left = document.querySelector("[data-archive-side=left]");
      const origin = parcelMap.containerPointToLayerPoint([0,0]);
      const expectedSeam = origin.x + split * parcelMap.getSize().x;
      const actualSeam = parseFloat(left.style.clipPath.split(",")[1]);
      const loaded = [...map.querySelectorAll("[data-archive-side] .leaflet-tile-loaded")];
      const visibility = loaded.map(tile => tile.style.opacity);
      loaded.forEach(tile => { tile.style.opacity = "0"; });
      let shot;
      try {
        shot = await captureReportMap(map, new AbortController().signal);
      } finally {
        loaded.forEach((tile, index) => { tile.style.opacity = visibility[index]; });
      }
      const image = new Image();
      image.src = shot.image;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const sample = (x) => [...context.getImageData(Math.round(x * image.width), Math.round(.23 * image.height), 1, 1).data];
      return {delta: Math.abs(actualSeam - expectedSeam), left: sample(.3), right: sample(.86), notices: shot.notices};
    })()`);
    assert.ok(pixels.delta < 1, "Przesunięcie i zoom przesuwają równo podkłady oraz separator");
    assert.deepEqual(pixels.left, [162, 126, 92, 255], JSON.stringify(pixels));
    assert.deepEqual(pixels.right, [55, 107, 98, 255], JSON.stringify(pixels));
    await change("dzialki-archive-year-left", "2005");
    await change("dzialki-archive-year-right", "2024");
    const retryRight = "Array.from(document.querySelectorAll('#dzialki-archive-compare-years button'))[1]";
    await waitFor(`!${retryRight}.hidden`, "Błąd po wyczerpaniu automatycznego ponowienia");
    await waitFor("document.querySelector('#dzialki-archive-compare-years [data-archive-status]').textContent.includes('Pokrycie zależy')",
      "Automatyczne odzyskanie kafelka po przekroczeniu czasu");
    assert.equal(attemptCounts.get(hungFixtureUrl), 2);
    assert.equal(attemptCounts.get(faultFixtureUrl), 2);
    const unchanged = [...attemptCounts].filter(([url]) => url.includes("time=2024-12-01") && url !== faultFixtureUrl);
    assert.ok(unchanged.length > 0);
    await evaluate(`${retryRight}.click(), true`);
    await waitFor(`${retryRight}.hidden && document.querySelectorAll('#dzialki-archive-compare-years [data-archive-status]')[1].textContent.includes('Pokrycie zależy')`);
    assert.equal(attemptCounts.get(faultFixtureUrl), 3);
    assert.equal(await evaluate(`getComputedStyle(${retryRight}).display`), "none");
    for (const [url, count] of unchanged) assert.equal(attemptCounts.get(url), count, "Działający kafelek zachowany po ręcznym ponowieniu");
  }
  if (live) {
    await sleep(1250);
    await screenshot("porownanie-2004-2023");
  }
  await evaluate("document.getElementById('dzialki-archive-compare').click(), true");
  await waitFor("document.querySelector('.dzialki-archive-compare-map').hidden && document.querySelector('#dzialki-year').offsetParent !== null");
  assert.equal(await evaluate("document.querySelectorAll('[data-archive-side] .leaflet-tile').length"), 0);
  assert.deepEqual(errors, []);
  await writeFile(join(out, "result.json"), JSON.stringify({ live, sent: [...sent], responses: [...responses], initialUnique,
    requests: [...requests], split: split - 1, timeoutAttempts: attemptCounts.get(hungFixtureUrl), errorAttempts: attemptCounts.get(faultFixtureUrl) }, null, 2));
  console.log("PASS " + task + (live ? " (GUGiK) " : " (atrapy) ") + out);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  await budget.close();
}
