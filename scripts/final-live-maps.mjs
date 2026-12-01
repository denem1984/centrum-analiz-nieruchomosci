import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { decodeContext, encodeContext } from "../app/js/context.js";
import { ESRI_MAP, ORTHO_WMS, orthoWmsOptions } from "../app/js/location/imagery.js";
import { archiveUrlForYear, archiveWmsOptionsForYear } from "../app/js/location/map-basemaps.js";
import { addressUrl } from "../app/js/location/start-client.js";
import { KIEG_ENDPOINT } from "../app/js/modules/dzialki/egib.js";
import { PLANNING_LAYERS } from "../app/js/modules/dzialki/planning-services.js";
import { THEMATIC_LAYERS } from "../app/js/modules/dzialki/thematic-services.js";
import { similarUrls } from "../app/js/modules/podobne/client.js";
import {
  buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, isAllowedDzialkiEgibRequest, waitForDebugger,
} from "./browser-smoke.mjs";
import { isAllowedPlanningRequest } from "./planning-allowlist.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { isAllowedThematicRequest } from "./thematic-allowlist.mjs";

const [headed, browserFlag, edge, live, focus, ...extra] = process.argv.slice(2);
const focusLayers = focus === "--remaining-layers";
const focusPog = focus === "--adopted-pog";
assert.ok(headed === "--headed" && browserFlag === "--browser" && edge && live === "--live-public-get"
  && (!focus || focusLayers || focusPog) && !extra.length,
  'Użycie: node scripts/final-live-maps.mjs --headed --browser "ścieżka do Edge" --live-public-get [--remaining-layers|--adopted-pog]');
const task = "final-live-maps";
const resultsDir = resolve(".local-results", task);
await mkdir(resultsDir, { recursive: true });
const output = await mkdtemp(join(resultsDir, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
if (!await budget.reserveLaunch()) { await budget.close(); throw new Error("Wyczerpano budżet Edge."); }
const profile = join(output, "profile");
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const child = spawn(chooseBrowserPath({ explicitPath: edge }), buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
let browser, page;
let rcnDates, addressContext, encodedAddress;
let phase = "start";
const requests = new Map();
const counts = new Map();
const outcomes = [];
const exceptions = [];
const city = "Olsztyn";
const teryt = "2862011";
const place = { name: city, simc7: "0964465", terc7: teryt };
const townHall = addressUrl(place, { name: "Plac Jana Pawła II", number: "1" });
const museum = similarUrls().address("Olsztyn, Zamkowa 2");
const station = [53.78447, 20.49702];
const fixtureContext = {
  version: "2", source: "start", kind: "miejscowosc", match: "exact",
  voivodeship: { code: "28", name: "warmińsko-mazurskie" },
  powiat: { code: "2862", name: city }, gmina: { terc7: teryt, name: city, kind: 1 }, place,
  point: { lat: station[0], lon: station[1], crs: "EPSG:4326", role: "place" },
};
const rasters = new Set(["osm", "esri", "high", "current", "archive", "dzialki", "budynki",
  ...Object.keys(PLANNING_LAYERS), ...Object.keys(THEMATIC_LAYERS)]);
const caps = { osm: 125, high: 50, current: 24, archive: 24, esri: 24, dzialki: 64, budynki: 36, kiegInfo: 38,
  ownership: 2, egibWfs: 6, townHall: 2, museum: 2, rcn: 1, health: 3 };
const servicePath = url => url.origin + url.pathname;
const kiegPath = new URL(KIEG_ENDPOINT).pathname;
const wmsImages = new Map([
  [ORTHO_WMS + "HighResolution", ["high", orthoWmsOptions("high")]],
  [ORTHO_WMS + "StandardResolution", ["current", orthoWmsOptions("current")]],
  [archiveUrlForYear(2025), ["archive", archiveWmsOptionsForYear(2025)]],
]);

function nearOlsztyn(lat, lon) {
  return lat > 53.69 && lat < 53.88 && lon > 20.27 && lon < 20.73;
}

function geographicBox(url, latitudeFirst = false) {
  const [a, b, c, d] = (url.searchParams.get("bbox") ?? url.searchParams.get("BBOX") ?? "").split(",").map(Number);
  const near = phase.startsWith("pila-") ? (lat, lon) => lat > 53.13 && lat < 53.17 && lon > 16.70 && lon < 16.77 : nearOlsztyn;
  return a < c && b < d && (latitudeFirst ? near(a, b) && near(c, d) : near(b, a) && near(d, c));
}

function tileRoute(url) {
  if (focusPog || (focusLayers && !phase.startsWith("podobne-"))) return null;
  const osm = url.hostname === "tile.openstreetmap.org";
  const prefix = osm ? "" : new URL(ESRI_MAP).pathname + "/tile";
  if (!osm && (url.origin !== new URL(ESRI_MAP).origin || !url.pathname.startsWith(prefix + "/"))) return null;
  const match = url.pathname.slice(prefix.length).match(osm ? /^\/(\d+)\/(\d+)\/(\d+)\.png$/ : /^\/(\d+)\/(\d+)\/(\d+)$/);
  if (!match || url.search) return null;
  const [z, a, b] = match.slice(1).map(Number);
  if (z < 12 || z > 19) return null;
  if (osm && phase === "start" && z !== 17) return null;
  const [x, y] = osm ? [a, b] : [b, a];
  const size = 2 ** z;
  const lon = (x + .5) / size * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / size))) * 180 / Math.PI;
  return nearOlsztyn(lat, lon) ? osm ? "osm" : "esri" : null;
}

function publicRoute(url, method, redirected) {
  if (method !== "GET" || url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
  if (url.href === townHall) return "townHall";
  if (url.href === museum) return "museum";
  if (url.href === BACKENDS.Dzialki.baseUrl + BACKENDS.Dzialki.healthPath) return "health";
  const q = url.searchParams;
  if (phase === "rcn-search" && rcnDates && servicePath(url) === BACKENDS.RCN.baseUrl + "/api/search"
      && q.get("city") === city && q.get("teryt") === "286201" && q.get("layer") === "lokale" && !q.has("street")
      && q.get("date_from") === rcnDates[0] && q.get("date_to") === rcnDates[1]
      && q.get("area_mode") === "none" && q.get("use_radius") === "false" && q.get("similar_mode") === "false") return "rcn";
  const tile = tileRoute(url);
  if (tile) return tile;
  const ortho = wmsImages.get(servicePath(url));
  if (ortho) {
    const params = Object.fromEntries([...q].map(([key, value]) => [key.toLowerCase(), value]));
    const [id, options] = ortho;
    const projection = id === "archive" ? "crs" : "srs";
    const expected = { service: "WMS", request: "GetMap", [projection]: "EPSG:3857", width: "256", height: "256",
      ...Object.fromEntries(Object.entries(options).filter(([key]) => !["minZoom", "maxZoom", "attribution"].includes(key))) };
    const box = (params.bbox ?? "").split(",").map(Number);
    return [...q].length === Object.keys(expected).length + 1 && Object.entries(expected).every(([key, value]) => params[key] === String(value))
      && box.length === 4 && box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] ? id : null;
  }
  if (isAllowedDzialkiEgibRequest(url, method)) {
    if (url.pathname === "/api/wfs") return !focusPog && geographicBox(url, true) ? "egibWfs" : null;
    if (url.pathname === kiegPath && q.has("LAYERS")) return geographicBox(url) ? "kiegInfo" : null;
    if (!focusPog && (servicePath(url) === KIEG_ENDPOINT || redirected)) return q.get("layers");
  }
  if (redirected && url.pathname === kiegPath && q.get("REQUEST") === "GetFeatureInfo") {
    const main = new URL(url);
    main.hostname = new URL(KIEG_ENDPOINT).hostname;
    if (isAllowedDzialkiEgibRequest(main, method) && geographicBox(url)) return "kiegInfo";
  }
  if (isAllowedPlanningRequest(url.href, method)) {
    const layer = Object.entries(PLANNING_LAYERS).find(([, def]) => def.url === servicePath(url) && q.get("layers") === def.layers)?.[0];
    if (layer) return layer;
    if (phase === "planning-details") {
      if (q.get("REQUEST") === "GetFeatureInfo" && url.hostname === "rejestr-urbanistyczny.gov.pl" && geographicBox(url, true)) {
        return url.pathname.includes("wms-pog") ? "pogInfo" : "mpzpInfoRu";
      }
      if (url.origin === BACKENDS.Dzialki.baseUrl && /\/api\/mpzp-(gmina-)?info$/.test(url.pathname)
          && nearOlsztyn(Number(q.get("lat")), Number(q.get("lon")))) return "mpzpInfo";
      if (url.pathname === "/api/dzinfo" && /^286201_1\./.test(q.get("id") ?? "")) return "dzinfo";
    }
  }
  if (isAllowedThematicRequest(url.href, method, { allowRedirectKiutHosts: redirected })) {
    if (url.pathname === "/api/ownership-national") return geographicBox(url, true) ? "ownership" : null;
    const layer = Object.entries(THEMATIC_LAYERS).find(([, def]) => new URL(def.url).pathname === url.pathname && q.get("layers") === def.layers)?.[0];
    if (layer) return layer;
  }
  return null;
}

async function intercept({ requestId, networkId, redirectedRequestId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin && request.method === "GET") return page.command("Fetch.continueRequest", { requestId });
  const name = publicRoute(url, request.method, Boolean(redirectedRequestId));
  const count = counts.get(name) ?? 0;
  if (name && count < (caps[name] ?? (name === "kiut" ? 38 : rasters.has(name) ? 28 : 3))) {
    counts.set(name, count + 1);
    if (await budget.reserveRequest(url.href)) {
      if (networkId) requests.set(networkId, {
        name, phase, url: requests.get(networkId)?.url ?? url.href, id: networkId,
      });
      return page.command("Fetch.continueRequest", { requestId });
    }
  }
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

async function js(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(async () => {
      const q = selector => document.querySelector(selector);
      const id = name => document.getElementById("start-" + name);
      const rcn = name => q("[data-rcn]")?.shadowRoot?.getElementById(name);
      const map = window.liveMaps?.at(-1);
      const mapNode = map?.getContainer() ?? id("map");
      const change = (el, value, type = "change") => {
        el.value = value; el.dispatchEvent(new Event(type, { bubbles: true }));
      };
      return (${expression});
    })()`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error("Błąd odczytu lokalnego widoku w Edge.");
  return result.value;
}
async function until(work, message, timeout = 18000) {
  const end = Date.now() + timeout;
  do {
    const value = await work();
    if (value) return value;
    await delay(200);
  } while (Date.now() < end);
  throw new Error(message);
}
async function step(name, work) {
  try { outcomes.push({ name, ...await work() }); }
  catch (error) { outcomes.push({ name, error: error.message }); process.exitCode = 1; }
  console.log(JSON.stringify(outcomes.at(-1)));
}
async function capture(name, expression = "mapNode?.scrollIntoView({ block: 'start' })") {
  await js(expression);
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}
async function route(name, context) {
  const selectors = { dzialki: ".dzialki-map", rcn: "#map", podobne: ".similar-map" };
  await page.command("Page.navigate", { url: origin + "/#/" + name + "?ctx=" + context });
  await until(() => js(`map?.getContainer().isConnected && mapNode.matches(${JSON.stringify(selectors[name])}) && map.getZoom() > 6`),
    "Mapa " + name + " nie wystartowała.");
}
async function showLayers(type, ids) {
  await js(`(() => {
    const root = mapNode.getRootNode();
    for (const name of ${JSON.stringify(ids)}) {
      const input = root.querySelector('[data-${type}-layer="' + name + '"]');
      for (let details = input.closest('details'); details; details = details.parentElement.closest('details')) details.open = true;
      if (!input.checked) input.click();
    }
  })()`);
}
async function base(id) {
  await js(`(() => {
    const radio = q('[data-base-layer="${id}"]');
    if (radio) { radio.click(); return; }
    const select = mapNode.getRootNode().querySelector('.shared-map-layer-panel select');
    select.closest('.shared-map-layer-panel').open = true;
    change(select, "${id}");
  })()`);
}
function imageRows(name, at) {
  return [...requests.values()].filter(row => row.name === name && row.phase === at && row.status === 200 && row.mime?.startsWith("image/") && row.finished);
}
async function rasterStatus(names, at, maxWait = 14000) {
  const end = Date.now() + maxWait;
  do {
    const rows = [...requests.values()].filter(row => row.phase === at && names.includes(row.name));
    if (rows.length > 0 && names.every(name => rows.some(row => row.name === name)) && rows.every(row => row.finished || row.error)) break;
    await delay(250);
  } while (Date.now() < end);
  const painted = new Set(await js(`[...mapNode.querySelectorAll('img.leaflet-tile-loaded')].filter(img => img.naturalWidth > 1).map(img => img.src)`));
  const result = {};
  for (const name of names) {
    const candidates = imageRows(name, at).sort((a, b) => Number(painted.has(b.url)) - Number(painted.has(a.url)));
    let sampled = 0, drawn = 0;
    for (const row of candidates) {
      if (sampled >= 24 || drawn > 0) break;
      const body = await page.command("Network.getResponseBody", { requestId: row.id }).catch(() => null);
      if (!body?.base64Encoded) continue;
      const content = await js(`(async () => {
        const bytes = Uint8Array.from(atob(${JSON.stringify(body.body)}), c => c.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], {type:${JSON.stringify(row.mime)}}));
        const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
        context.drawImage(image, 0, 0);
        const rgba = context.getImageData(0, 0, image.width, image.height).data;
        return image.width > 1 && image.height > 1 && rgba.some((value, index) => index % 4 === 3 && value > 0);
      })()`).catch(() => null);
      if (content !== null) sampled += 1;
      if (content) drawn += 1;
    }
    result[name] = { images: candidates.length, rendered: candidates.filter(row => painted.has(row.url)).length,
      sampled, hasDrawing: drawn > 0 };
  }
  return result;
}

async function readOwnership() {
  await showLayers("thematic", ["ownership"]);
  return until(() => js(`(() => {
    const status = q('[data-thematic-status=ownership]');
    return ['ready','incomplete','error','empty'].includes(status.dataset.state)
      ? { state: status.dataset.state, paths: map.getPane('dzialki-ownership-pane').querySelectorAll('path').length, summary: status.textContent } : null;
  })()`), "Nie zakończono odczytu grup własności.", 40000).catch(() => null);
}

function pointContext(lat, lon) {
  return encodeContext({ version: "1", source: "start", kind: "punkt", match: "exact", point: { lat, lon, crs: "EPSG:4326" } }).encoded;
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") void intercept(params).catch(error => {
      if (!/invalid (?:interception|request)\s*id/i.test(error.message)) exceptions.push("Błąd procedury przechwytywania GET");
      void page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }).catch(() => {});
    });
    if (method === "Runtime.exceptionThrown") exceptions.push("Wyjątek JavaScript");
    const row = requests.get(params.requestId);
    if (!row) return;
    if (method === "Network.responseReceived") Object.assign(row, { status: params.response.status, mime: params.response.mimeType });
    if (method === "Network.responseReceivedExtraInfo" && !row.status) row.status = params.statusCode;
    if (method === "Network.loadingFinished") row.finished = true;
    if (method === "Network.loadingFailed") row.error = params.corsErrorStatus ? "CORS" : params.errorText;
  };
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Network.enable", { maxTotalBufferSize: 64000000, maxResourceBufferSize: 4000000 });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1120, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/#/start" });
  await until(() => js("!!q('#start-map.leaflet-container') && id('voiv').options.length > 1"), "Start nie jest gotowy.");
  await js("window.liveMaps = [], L.Map.addInitHook(function () { liveMaps.push(this); }), true");
  await step("start-adres-i-podkład", async () => {
    await js("change(id('mode'),'address'), change(id('voiv'),'28'), change(id('county'),'2862'), change(id('commune'),'2862011'), change(id('place-query'),'Olsztyn','input'), id('find-place').click()");
    await until(() => js("[...id('place').options].some(option => option.value === '0964465')"), "Brak miejscowości Olsztyn.");
    await js("change(id('place'),'0964465')");
    await until(() => js("[...id('street').options].some(option => option.value === '37496')"), "Brak ulicy dla urzędu.");
    await js("change(id('street'),'37496'), change(id('house'),'1','input'), id('form').requestSubmit()");
    encodedAddress = await until(() => js("id('map-caption').textContent.includes('Punkt adresowy') && new URLSearchParams(location.hash.split('?')[1]).get('ctx')"), "UUG nie potwierdził punktu ratusza.", 26000);
    addressContext = decodeContext(encodedAddress).context;
    assert.equal(addressContext?.point?.role, "address");
    if (focus) return { address: true };
    await delay(1550);
    const osm = await rasterStatus(["osm"], phase);
    phase = "start-hd";
    await base("high");
    const imagery = await rasterStatus(["high"], phase);
    await capture("start-ortofotomapa");
    return { address: true, ...osm, ...imagery };
  });

  if (!focus) {
    const stationContext = encodeContext(fixtureContext).encoded;
    await step("dzialki-egib-i-podkłady", async () => {
      phase = "egib";
      await route("dzialki", stationContext);
      await js(`map.setView(${JSON.stringify(station)}, 17, { animate: false }), true`);
      await showLayers("egib", ["numbers", "parcels", "buildings"]);
      const egib = await rasterStatus(["dzialki", "budynki"], phase);
      const labels = await until(() => js("mapNode.querySelectorAll('[data-egib-label]').length"),
        "Brak etykiet EGiB.", 14000).catch(() => 0);
      const status = await js("q('#dzialki-egib-status')?.textContent");
      await capture("dzialki-egib");
      const imagery = {};
      for (const id of ["current", "archive", "esri"]) {
        phase = "base-" + id;
        await base(id);
        Object.assign(imagery, await rasterStatus([id], phase, 10000));
      }
      await base("osm");
      await js("['numbers','parcels','buildings'].forEach(id => { const i = q('[data-egib-layer=' + id + ']'); if (i.checked) i.click(); })");
      return { labels, status, ...egib, ...imagery };
    });

    await step("dzialki-planowanie", async () => {
      phase = "planning";
      const layers = Object.keys(PLANNING_LAYERS);
      await showLayers("planning", layers);
      const rasters = await rasterStatus(layers, phase, 18000);
      await capture("dzialki-planowanie");
      await js("['pogDraftRu','pogDraftGugik','buildingLines'].forEach(id => q('[data-planning-layer=' + id + ']').click())");
      phase = "planning-details";
      await js(`(() => {
        const bounds = mapNode.getBoundingClientRect();
        mapNode.dispatchEvent(new MouseEvent('click', {bubbles:true, clientX:bounds.left + bounds.width / 2, clientY:bounds.top + bounds.height / 2}));
      })()`);
      const details = await until(() => js(String.raw`(() => {
        const sections = [...q('.dzialki-planning-popup')?.querySelectorAll('section') ?? []];
        return sections.length === 2 && sections.every(section => section.dataset.state !== 'loading')
          ? sections.map(section => ({ title: section.querySelector('h4').textContent, state: section.dataset.state,
              station: /DWORCA GŁÓWNEGO/i.test(section.textContent), zone: section.textContent.match(/strefa:\s*(\d+[A-Z]{2})/i)?.[1] })) : null;
      })()`), "Popup planowania pozostał niegotowy.", 50000).catch(() => []);
      await capture("dzialki-szczegoly");
      await js("map.closePopup(), ['mpzp','pogAdopted'].forEach(id => q('[data-planning-layer=' + id + ']').click())");
      return { rasters, details };
    });

    await step("dzialki-warstwy-tematyczne", async () => {
      phase = "thematic";
      await showLayers("thematic", ["rwdz", "flood", "kiut"]);
      const rasters = await rasterStatus(["rwdz", "flood", "kiut"], phase, 18000);
      await capture("dzialki-tematyczne");
      await js("['rwdz','flood','kiut'].forEach(id => q('[data-thematic-layer=' + id + ']').click()), map.setView(map.getCenter(), 19, {animate:false}), true");
      phase = "ownership";
      const ownership = await readOwnership();
      await capture("dzialki-wlasnosc");
      return { rasters, ownership };
    });

    await step("rcn-transakcje-i-mpzp", async () => {
      const { street, ...shared } = addressContext ?? fixtureContext;
      const context = encodeContext({ ...shared, kind: "miejscowosc", point: { ...shared.point, role: "place" } }).encoded;
      phase = "rcn-search";
      await route("rcn", context);
      await until(() => js("rcn('city')?.value === 'Olsztyn' && !!rcn('searchBtn')"), "RCN nie przejął miejscowości.");
      rcnDates = await js("rcn('last12').click(), [rcn('date_from').value, rcn('date_to').value]");
      await js("rcn('searchBtn').click()");
      const summary = await until(() => js("rcn('status')?.textContent.includes('W tabeli:') && rcn('rcn-map-count')?.textContent"), "Brak gotowego wyniku RCN.", 70000);
      const markers = await js("mapNode.querySelectorAll('svg path.leaflet-interactive').length");
      assert.ok(markers > 0, "Brak markerów transakcji.");
      phase = "rcn-mpzp";
      await showLayers("planning", ["mpzp"]);
      const mpzp = await rasterStatus(["mpzp"], phase);
      const remainingMarkers = await js("mapNode.querySelectorAll('svg path.leaflet-interactive').length");
      assert.equal(remainingMarkers, markers);
      const baseTiles = await js("mapNode.querySelectorAll('img.leaflet-tile-loaded[src^=\"https://tile.openstreetmap.org/\"]').length");
      await capture("rcn-mapa");
      return { summary, markers, baseTiles, ...mpzp };
    });
  }

  if (!focusPog) await step("podobne-adres-i-warstwa", async () => {
    assert.ok(encodedAddress, "Brak potwierdzonego punktu adresowego ze Startu.");
    phase = "podobne-address";
    await route("podobne", encodedAddress);
    await js(`(() => {
      const form = q('[data-part=comparisons] form');
      change(form.querySelector('[data-field=address]'), 'Olsztyn, Zamkowa 2','input');
      form.requestSubmit();
    })()`);
    await until(() => js("!q('[data-part=comparisons] [data-field=locate]')?.disabled"), "Adres porównawczy nie jest gotowy.");
    await js(String.raw`(() => {
      const candidates = q('[data-part=comparisons] [data-field=candidates]');
      if (!candidates.hidden) [...candidates.querySelectorAll('button')].find(button => /Zamkowa\s+2\b/i.test(button.textContent))?.click();
    })()`);
    const distance = await until(() => js("q('[data-part=comparisons] [data-field=distance]').textContent.match(/Odległość: ([\\d,]+ (?:m|km))$/)?.[1]"), "Nie wyświetlono odległości.");
    const markers = await js("mapNode.querySelectorAll('.similar-pin').length");
    assert.equal(markers, 2);
    await js("q('[data-part=lines]').click()");
    phase = "podobne-mpzp";
    await showLayers("planning", ["mpzp"]);
    const mpzp = await rasterStatus(["mpzp"], phase);
    await capture("podobne-mapa");
    const baseTiles = await js("mapNode.querySelectorAll('img.leaflet-tile-loaded[src^=\"https://tile.openstreetmap.org/\"]').length");
    return { distance, markers, baseTiles, ...mpzp };
  });

  if (focusLayers) {
    await step("linie-zabudowy-przykład-gugik", async () => {
      phase = "vector-lines";
      // The same public vector-plan sample as in map-layout-smoke.mjs.
      const radians = 180 / Math.PI;
      const lat = (2 * Math.atan(Math.exp(6840382.314 / 6378137)) - Math.PI / 2) * radians;
      const lon = 2376394.2425 / 6378137 * radians;
      await route("dzialki", pointContext(lat, lon));
      await js("q('#dzialki-measure-clear').click(), [...document.querySelectorAll('[data-egib-layer]')].forEach(input => { if (input.checked) input.click(); })");
      await js("map.setZoom(19.5, { animate: false }), true");
      await showLayers("planning", ["buildingLines"]);
      const result = await rasterStatus(["buildingLines"], phase);
      await capture("linie-zabudowy");
      await js("q('[data-planning-layer=buildingLines]').click()");
      return result;
    });
    await step("pila-budynki-isok-i-wlasnosc", async () => {
      phase = "pila-layers";
      await route("dzialki", pointContext(53.1508, 16.7385));
      await js("map.setZoom(17.6, { animate: false }), true");
      await showLayers("egib", ["buildings"]);
      await showLayers("thematic", ["flood"]);
      const result = await rasterStatus(["budynki", "flood"], phase);
      await capture("pila-budynki-isok");
      await js("q('[data-egib-layer=buildings]').click(), q('[data-thematic-layer=flood]').click(), map.setZoom(19, { animate: false }), true");
      phase = "pila-ownership";
      const ownership = await readOwnership();
      await capture("pila-wlasnosc");
      return { ...result, ownership };
    });
  }
  if (focusPog) await step("uchwalony-pog-ratusz", async () => {
    assert.ok(encodedAddress, "Brak punktu ratusza.");
    phase = "adopted-raster";
    await route("dzialki", encodedAddress);
    await js("[...document.querySelectorAll('[data-egib-layer]')].forEach(input => { if (input.checked) input.click(); }), map.setZoom(16, { animate: false }), true");
    await showLayers("planning", ["pogAdopted"]);
    const result = await rasterStatus(["pogAdopted"], phase, 18000);
    await capture("ratusz-pog-rysunek");
    phase = "planning-details";
    await js(`(() => {
      const bounds = mapNode.getBoundingClientRect();
      mapNode.dispatchEvent(new MouseEvent('click', {bubbles:true, clientX:bounds.left + bounds.width / 2, clientY:bounds.top + bounds.height / 2}));
    })()`);
    const details = await until(() => js(String.raw`(() => {
      const section = q('.dzialki-planning-popup section');
      return section?.dataset.state && section.dataset.state !== 'loading'
        ? { state: section.dataset.state, zone: section.textContent.match(/strefa:\s*(\d+[A-Z]{2})/i)?.[1] } : null;
    })()`), "Popup uchwalonego POG nie zakończył pobierania.", 30000).catch(() => null);
    await capture("ratusz-pog-szczegoly");
    return { ...result, details };
  });
} finally {
  const statuses = [...requests.values()].map(({ name, phase, status, mime, error, finished }) => ({ name, phase, status, mime, error, finished }));
  await writeFile(join(output, "result.json"), JSON.stringify({ outcomes, exceptions, statuses, budget: budget.snapshot() }, null, 2));
  console.log("Wyniki lokalne: " + output);
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  await budget.close();
}
