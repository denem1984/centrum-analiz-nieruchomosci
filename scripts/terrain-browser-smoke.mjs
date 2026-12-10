import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget, validateSmokeTask } from "./smoke-budget.mjs";
import { buildParcelUrl } from "../app/js/modules/dzialki/search.js";
import { APP_STAGE } from "../app/js/config.js";
import { planningSmokeFixture } from "./planning-smoke-fixtures.mjs";

const task = validateSmokeTask(process.argv[2]);
const fixtureMode = process.argv[4] === "--fixture";
assert.ok(process.argv.length === (fixtureMode ? 5 : 4),
  'Użycie: node scripts/terrain-browser-smoke.mjs id-zadania "<ścieżka do Edge>" [--fixture]');
const output = resolve(".local-results/terrain");
const parcel = "286201_1.0044.1/15"; // Public municipal recreation site, Ukiel.
const context = {
  version: "2", source: "start", kind: "dzialka", match: "exact",
  voivodeship: { code: "28", name: "warmińsko-mazurskie" },
  powiat: { code: "2862", name: "Olsztyn" },
  gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 },
  district: { id: "286201_1.0044", name: "0044" },
  parcel: { id: parcel },
  point: { lat: 53.77801862692028, lon: 20.45018410669262, role: "parcel", crs: "EPSG:4326" },
};
const parcelUrl = buildParcelUrl(context.district.id, "1/15");
const encoded = Buffer.from(JSON.stringify(context)).toString("base64url");
const browserPath = chooseBrowserPath({ explicitPath: process.argv[3] });
assert.ok(browserPath, "Podaj ścieżkę do Edge jako drugi argument.");
await mkdir(output, { recursive: true });
const out = await mkdtemp(join(output, "run-"));
const profile = join(out, "profile");
const budget = await openSmokeBudget(resolve(".local-results/budgets", task + ".json"), task);
const server = createStaticServer();
let child, browser, page;

function terrainFixture(url) {
  function text(body) {
    return { responseCode: 200, responseHeaders: [
      { name: "Content-Type", value: "text/plain; charset=utf-8" },
      { name: "Access-Control-Allow-Origin", value: "*" },
    ], body: Buffer.from(body).toString("base64") };
  }
  if (url.href === parcelUrl) {
    return text("0\n" + parcel + "|286201_1|1/15|Powiat testowy|Gmina testowa|Obręb testowy|"
      + "POLYGON((20.4495 53.7775,20.4507 53.7775,20.4507 53.7785,20.4495 53.7785,20.4495 53.7775))");
  }
  if (url.hostname === "tile.openstreetmap.org") return planningSmokeFixture(url.href);
  const points = url.searchParams.get("list").split(",");
  const coordinates = points.map(point => point.split(" ").map(Number));
  const [firstNorth, firstEast] = coordinates[0];
  const profileLine = points.length > 40 && points.length < 65
    && coordinates.every(([, east]) => Math.abs(east - firstEast) <= 3);
  return text(points.map((point, index) => {
    const [north, east] = coordinates[index];
    const height = profileLine
      ? (index === 4 || index === 30 ? 0 : index < 19 ? 0.1 * (index % 5 + 1) : 2 + Math.abs(north - firstNorth) / 100)
      : 108 + 0.08 * (east - 596000) + 7 * Math.sin(east / 35) + 0.015 * (north - 650000);
    return point + " " + height.toFixed(2);
  }).join(","));
}

async function evaluate(expression, timeout = 10000) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate",
    { expression, returnByValue: true, awaitPromise: true }, timeout);
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function until(expression, ms = 35000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const result = await evaluate(expression);
    if (result) return result;
    await wait(250);
  }
  throw new Error("Nie osiągnięto stanu: " + expression);
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(out, name + ".png"), Buffer.from(data, "base64"));
}

try {
  assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet przeglądarki.");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = async ({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    const url = new URL(request.url);
    const permitted = url.protocol === "https:" && (
      url.href === parcelUrl
      || (url.hostname === "tile.openstreetmap.org" && /^\/\d+\/\d+\/\d+\.png$/.test(url.pathname))
      || (url.hostname === "services.gugik.gov.pl" && url.pathname === "/nmt/"
        && [...url.searchParams.keys()].join() === "request,list"
        && url.searchParams.get("request") === "GetHByPointList"
        && /^\d{1,7} \d{1,7}(,\d{1,7} \d{1,7}){0,319}$/.test(url.searchParams.get("list")))
    );
    try {
      if (fixtureMode && request.method === "GET" && permitted) {
        await page.command("Fetch.fulfillRequest", { requestId, ...terrainFixture(url) });
      } else if (request.method === "GET" && (url.origin === origin || (!fixtureMode && permitted && await budget.reserveRequest(url.href)))) {
        await page.command("Fetch.continueRequest", { requestId });
      } else {
        await page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
      }
    } catch { /* The tab can exit with a pending resource. */ }
  };
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/#/start" });
  try {
    await until("location.protocol === 'http:' && Boolean(document.querySelector('main'))");
    await evaluate("(" + (async encodedContext => {
      const { loadLeaflet } = await import("/js/modules/dzialki/leaflet-loader.js");
      const leaflet = await loadLeaflet();
      const createMap = leaflet.map;
      leaflet.map = function (container, options) {
        const map = createMap(container, options);
        if (map.getContainer().classList.contains("dzialki-map")) window.terrainSmokeMap = map;
        return map;
      };
      location.hash = "#/dzialki?ctx=" + encodedContext;
    }).toString() + ")(" + JSON.stringify(encoded) + ")");
    await until("Boolean(document.querySelector('#dzialki-slope:enabled'))");
    assert.equal(await evaluate("document.getElementById('app-version').textContent"),
      "Centrum Analiz Nieruchomości · wersja " + APP_STAGE);
    const parcelResult = await evaluate("(async () => { const { parseParcelText } = await import('/js/modules/dzialki/search.js'); "
      + "const response = await fetch(" + JSON.stringify(parcelUrl) + "); return parseParcelText(await response.text(), "
      + JSON.stringify(parcel) + ", {requireExactId:true})?.id; })()", 20000);
    assert.equal(parcelResult, parcel);
    await until("Boolean(document.querySelector('.dzialki-selected-parcel'))");
    await evaluate("void window.terrainSmokeMap.setView(" + JSON.stringify([context.point.lat, context.point.lon])
      + ", 17, { animate: false })");
    await evaluate("document.querySelector('#dzialki-slope').closest('details').open = true; document.querySelector('#dzialki-slope').click()");
    const slopeResult = await until("document.querySelector('.dzialki-slope-info [data-state]')?.dataset.state?.match(/^(ready|incomplete|error)$/)?.[0]");
    assert.ok(["ready", "incomplete"].includes(slopeResult), await evaluate("document.querySelector('.dzialki-slope-info [data-state]').textContent"));
    const slope = await evaluate("(" + (async () => {
      const image = document.querySelector(".dzialki-slope-image");
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3]) colors.add(pixels.slice(i, i + 3).join(","));
      return { classes: colors.size, legend: document.querySelectorAll(".dzialki-slope-legend li").length,
        status: document.querySelector(".dzialki-slope-info [data-state]").textContent };
    }).toString() + ")()");
    assert.ok(slope.classes >= 2 && slope.legend === 6, JSON.stringify(slope));
    await evaluate("document.querySelector('#dzialki-draw-profile').click()");
    await wait(300); // Let Leaflet resize after the drawing controls appear.
    await evaluate("(" + (() => {
      const map = window.terrainSmokeMap;
      const frame = map.getContainer();
      const rect = frame.getBoundingClientRect();
      for (const point of [[53.7777474, 20.4499902], [53.7782328, 20.4500069]]) {
        const offset = map.latLngToContainerPoint(point);
        frame.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, detail: 1,
          clientX: rect.left + offset.x, clientY: rect.top + offset.y }));
      }
      document.querySelector("#dzialki-measure-finish").click();
    }).toString() + ")()");
    await until("Boolean(document.querySelector('.dzialki-profile-chart'))");
    const check = await evaluate("(" + (() => {
      const chart = document.querySelector(".dzialki-profile-chart");
      const range = document.querySelector(".dzialki-profile-cursor");
      const marker = document.querySelector(".dzialki-profile-marker");
      const before = marker.getAttribute("d");
      range.value = range.max;
      range.dispatchEvent(new Event("input", { bubbles: true }));
      const afterKeyboard = marker.getAttribute("d");
      const rect = chart.getBoundingClientRect();
      chart.dispatchEvent(new PointerEvent("pointermove", { clientX: rect.left + rect.width * 0.6, clientY: rect.top + 10 }));
      const sampleReadouts = [];
      for (let i = 0; i <= Number(range.max); i++) {
        range.value = String(i);
        range.dispatchEvent(new Event("input", { bubbles: true }));
        sampleReadouts.push(document.querySelector(".dzialki-profile-readout").textContent);
      }
      range.value = "4";
      range.dispatchEvent(new Event("input", { bubbles: true }));
      return {
        range: Number(range.max) + 1,
        confirmedZero: sampleReadouts.some(text => text.endsWith("· 0 m n.p.m.")),
        hasGap: sampleReadouts.some(text => text.endsWith("· brak wysokości")),
        cursorMoved: before !== afterKeyboard && afterKeyboard !== marker.getAttribute("d"),
        summary: document.querySelector(".dzialki-profile-summary").textContent,
        readout: document.querySelector(".dzialki-profile-readout").textContent,
        hasPlot: chart.querySelector(".dzialki-profile-line").getAttribute("d").includes("L"),
      };
    }).toString() + ")()");
    assert.ok(check.hasPlot && check.cursorMoved && check.range >= 53 && check.range <= 57);
    if (fixtureMode) assert.ok(check.confirmedZero && check.hasGap, JSON.stringify(check));
    console.log(JSON.stringify({ parcel: parcelResult, slope, profile: check }));
    await evaluate(`(() => {
      for (const input of document.querySelectorAll('[data-egib-layer]:checked')) input.click();
      document.querySelector('.dzialki-profile-chart').scrollIntoView({block:'end', container:'nearest'});
      window.terrainSmokeMap.closePopup();
    })()`);
    await until("Boolean(document.querySelector('.dzialki-slope-image')?.dataset.reportPlanningLayer)"
      + " && ['ready','incomplete'].includes(document.querySelector('.dzialki-slope-info [data-state]').dataset.state)"
      + " && !document.querySelector('.leaflet-popup')");
    await screenshot("ukiel");
    const snapshot = await evaluate("(async () => { const { captureReportMap } = await import('/js/modules/dzialki/report-snapshot.js'); "
      + "const { visiblePlanningLayers, slopeStep } = await captureReportMap(document.querySelector('.dzialki-map'), new AbortController().signal); "
      + "return { visiblePlanningLayers, slopeStep }; })()", 20000);
    assert.ok(snapshot.visiblePlanningLayers.includes("slope"), JSON.stringify(snapshot));
    assert.ok(Number.isInteger(snapshot.slopeStep) && snapshot.slopeStep > 0);
    assert.match(slope.status, new RegExp("Odstęp punktów na mapie: " + snapshot.slopeStep + " m"));
    await page.command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: out });
    await evaluate("document.querySelector('#dzialki-pdf-add-map').click()");
    await until("Boolean(document.querySelector('#dzialki-pdf-remove-map-0'))", 50000);
    await evaluate("document.querySelector('#dzialki-pdf-save').click()");
    let pdf;
    for (let i = 0; i < 80; i++) {
      const filename = (await readdir(out)).find(name => /^raport-nieruchomosc-\d{4}-\d{2}-\d{2}\.pdf$/.test(name));
      if (filename) {
        const bytes = await readFile(join(out, filename));
        if (bytes.subarray(-30).includes(Buffer.from("%%EOF"))) {
          assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
          const evidenceFile = "ukiel-nachylenie.pdf";
          await writeFile(join(out, evidenceFile), bytes);
          pdf = { filename: evidenceFile, bytes: bytes.length };
          break;
        }
      }
      await wait(250);
    }
    assert.ok(pdf, "Przeglądarka nie zapisała pełnego PDF.");
    if (fixtureMode) {
      await evaluate("document.querySelector('.dzialki-profile-readout').scrollIntoView({block:'end'})");
      await screenshot("profil-nizinny");
    }
    const result = { fixtureMode, version: APP_STAGE, parcel: parcelResult, slope, profile: check, snapshot, pdf, budget: budget.snapshot(), out };
    if (fixtureMode) assert.deepEqual(result.budget.requests, {});
    await writeFile(join(out, "report.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    await screenshot("failure").catch(() => {});
    console.error(out, await evaluate("document.querySelector('.dzialki-slope-info')?.innerText + ' / ' + document.querySelector('.dzialki-profile-status')?.textContent").catch(() => ""));
    throw error;
  }
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child?.kill();
  server.close();
  await budget.close();
}
