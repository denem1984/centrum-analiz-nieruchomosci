import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { createRcnDemo } from "../app/js/modules/rcn/demo.js";
import { createOffersDemoFetch } from "../app/js/modules/oferty/demo.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, isCanceledFixtureInterception, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, browserFlag, browserPathArg, scenario] = process.argv.slice(2);
const publicFlag = scenario === "--public-map";
const terrainLive = scenario === "--terrain-live";
const rcnTerrain = scenario === "--rcn-terrain";
const startBasemaps = scenario === "--start-basemaps" || terrainLive;
const archiveScenario = scenario === "--archive-orthophoto";
const verificationLive = scenario === "--verification-live";
const verification = scenario === "--verification" || verificationLive;
const mapLayout = scenario === "--maps-layout" || startBasemaps || archiveScenario || rcnTerrain;
const dashboardLayout = scenario === "--dashboard-layout";
const preciseZoom = scenario === "--precise-zoom";
const rcnStreetScope = scenario === "--rcn-street-scope";
const touchTargets = scenario === "--touch-targets";
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserPathArg
  && (!scenario || publicFlag || mapLayout || dashboardLayout || preciseZoom || verification || rcnStreetScope || touchTargets || scenario === "--street-search"),
  'Użycie: node scripts/start-browser-smoke.mjs --headed --browser "ścieżka do Edge" [--public-map|--street-search|--rcn-street-scope|--maps-layout|--dashboard-layout|--precise-zoom|--start-basemaps|--terrain-live|--verification|--verification-live|--archive-orthophoto]');
const browserPath = chooseBrowserPath({ explicitPath: browserPathArg });
assert.ok(browserPath);
const artifacts = resolve(".local-results", "start-browser-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const tasks = {
  "--touch-targets": "audyt-cele-dotykowe",
  "--rcn-street-scope": "uwagi-pdf",
  "--maps-layout": "shared-maps-layout-a",
  "--dashboard-layout": "dashboard-layout-a",
  "--precise-zoom": "precise-map-zoom",
  "--street-search": "start-place-street-search",
  "--start-basemaps": "podklady-terenu",
  "--terrain-live": "podklady-terenu",
  "--rcn-terrain": "audyt-rcn-podklady-terenu",
  "--archive-orthophoto": "ortofotomapa-archiwalna",
  "--verification": "weryfikacja-klimada-energia",
  "--verification-live": "weryfikacja-klimada-energia",
};
const task = tasks[scenario] ?? "start-m3c";
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet M3c");
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let touchMeasurements;
let previewServer;
let previewOrigin;
if (scenario === "--street-search") {
  previewServer = createStaticServer({ rootDir: "docs/previews" });
  previewServer.listen(0, "127.0.0.1");
  await once(previewServer, "listening");
  previewOrigin = "http://127.0.0.1:" + previewServer.address().port;
}
const errors = [];
const interceptionErrors = [];
const failedRequests = new Map();
const requests = { rcn: [], oferty: [], prg: [], uug: [], uldk: [] };
const climateRequests = [];
const mapRequests = new Set();
const basemapIds = ["osm", "topographic", "relief", "elevation", "high", "current", "esri", "archive"];
const terrainPath = "/wss/service/PZGIK/NMT/GRID1/WMTS/";
const terrainLayers = { ShadedRelief: "Cieniowanie", HypsometryAndShadedRelief: "HipsoCien" };
let terrainRequests = 0;
const mapSizes = {};
const wheelResults = {};
const rcnDemo = createRcnDemo({});
const ofertyDemo = createOffersDemoFetch();
const polygon = [[20.47, 53.77], [20.48, 53.77], [20.48, 53.78], [20.47, 53.78], [20.47, 53.77]];
const parcelId = "286201_1.0001.12/3";
const publicUrls = [
  "https://mapy.geoportal.gov.pl/wss/ims/maps/PRG_gugik_wyszukiwarka/FeatureServer/0/query?where=teryt%3D%272862011%27&outFields=teryt%2Cnazwa&returnGeometry=true&outSR=4326&f=json",
  "https://services.gugik.gov.pl/uug/?request=GetAddress&address=Olsztyn%2C+Aleja+Warszawska&teryt=2862",
  "https://uldk.gugik.gov.pl/?request=GetParcelById&id=281603_4.0001.1849&result=id%2Cteryt%2Cparcel%2Ccounty%2Ccommune%2Cregion%2Cgeom_wkt&srid=4326",
];
const sent = new Set();
let verifyPublic = false;
let page;
let browser;

async function evaluate(code) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const id = (name) => document.getElementById("start-" + name);
      const rcn = (name) => document.querySelector("[data-rcn]")?.shadowRoot?.getElementById(name);
      const part = (scope, name) => document.querySelector("[data-" + scope + "]")?.querySelector('[data-part="' + name + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const twoColumns = (root, sidebar, content) => {
        const left = root?.querySelector(sidebar)?.getBoundingClientRect();
        const right = root?.querySelector(content)?.getBoundingClientRect();
        return left && right && left.right < right.left && Math.abs(left.top - right.top) < 2;
      };
      const change = (name, value, event = "change") => {
        id(name).value = value;
        id(name).dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${code});
    })()`, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}
async function check(code) {
  for (let n = 0; n < 140; n += 1) {
    if (await evaluate(code)) return;
    await sleep(55);
  }
  await screenshot("blad");
  throw new Error(code + " • " + await evaluate("id('status')?.textContent ?? rcn('status')?.textContent ?? document.querySelector('#module-view')?.innerText.slice(0,300)"));
}

async function checkWheelZoom(route) {
  await evaluate(`go(${JSON.stringify(route)})`);
  await check(`layoutMaps.at(-1)?.getContainer().isConnected
    && Number.isFinite(layoutMaps.at(-1).getZoom())
    && document.querySelector('[aria-current=page]').dataset.moduleLink === ${JSON.stringify(route)}`);
  if (route === "start") await check("id('status').textContent.includes('Wczytano wspólną lokalizację')");
  const point = await evaluate(`(() => {
    const map = layoutMaps.at(-1);
    map.getContainer().scrollIntoView({ block: "start" });
    const bounds = map.getContainer().getBoundingClientRect();
    return { x: Math.round(bounds.left + bounds.width * .35), y: Math.round(bounds.top + bounds.height * .3) };
  })()`);
  const read = () => evaluate("layoutMaps.at(-1).getZoom()");
  const initial = await read();
  async function wheel(deltaY, shift = false) {
    await page.command("Input.dispatchMouseEvent", {
      type: "mouseWheel", ...point, deltaX: 0, deltaY, modifiers: shift ? 8 : 0,
    });
  }
  await wheel(-100);
  await check(`layoutMaps.at(-1).getZoom() - ${initial} >= .5`);
  const normal = await read();
  const anchor = await evaluate(`(() => {
    const map = layoutMaps.at(-1);
    const point = map.mouseEventToContainerPoint(${JSON.stringify({ clientX: point.x, clientY: point.y })});
    return { position: [point.x, point.y], latlng: map.containerPointToLatLng(point), scrollY };
  })()`);
  await wheel(-100, true);
  await check(`Math.abs(layoutMaps.at(-1).getZoom() - ${normal} - .1) < .001`);
  const preciseIn = await read();
  const drift = await evaluate(`layoutMaps.at(-1).latLngToContainerPoint(${JSON.stringify(anchor.latlng)})
    .distanceTo(L.point(${JSON.stringify(anchor.position)}))`);
  assert.ok(drift <= 1.5, `${route}: punkt pod kursorem przesunął się o ${drift} px`);
  await wheel(100, true);
  await check(`Math.abs(layoutMaps.at(-1).getZoom() - ${normal}) < .001`);
  const preciseOut = await read();
  await wheel(100);
  await check(`${normal} - layoutMaps.at(-1).getZoom() >= .5`);
  const normalOut = await read();
  assert.equal(await evaluate("scrollY"), anchor.scrollY, route + ": rolka nad mapą przewinęła stronę");
  wheelResults[route] = { initial, normal, preciseIn, preciseOut, normalOut, anchorDriftPx: drift };
  await screenshot("zoom-" + route);
  if (route === "start") {
    const max = await evaluate(`(() => {
      const map = layoutMaps.at(-1);
      map.setZoom(map.getMaxZoom(), { animate: false });
      return map.getMaxZoom();
    })()`);
    await wheel(-100, true);
    await sleep(80);
    assert.equal(await read(), max);
    for (let i = 0; i < 6; i += 1) await wheel(10, true);
    await check(`Math.abs(layoutMaps.at(-1).getZoom() - ${max} + .1) < .001`);
    await evaluate("scrollTo(0, 0)");
    await page.command("Input.dispatchMouseEvent", { type: "mouseWheel", x: 700, y: 20, deltaX: 0, deltaY: 160 });
    await check("scrollY > 0");
    assert.ok(Math.abs(await read() - max + .1) < .001, "Przewijanie poza mapą zmieniło zoom");
  }
}

async function leaveRcn() {
  await evaluate("go('oferty')");
}

async function fulfill(requestId, response) {
  return page.command("Fetch.fulfillRequest", {
    requestId, responseCode: response.status,
    body: Buffer.from(await response.arrayBuffer()).toString("base64"),
    responseHeaders: [
      { name: "Content-Type", value: response.headers.get("Content-Type") ?? "text/plain" },
      { name: "Access-Control-Allow-Origin", value: "*" },
    ],
  });
}

async function handle({ requestId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin || url.origin === previewOrigin) return page.command("Fetch.continueRequest", { requestId });
  assert.equal(request.method, "GET");
  if (verifyPublic && publicUrls.includes(url.href) && !sent.has(url.href)) {
    assert.ok(await budget.reserveRequest(url.href), "Wyczerpano budżet żądań do GUGiK");
    sent.add(url.href);
    return page.command("Fetch.continueRequest", { requestId });
  }
  const json = (payload) => fulfill(requestId, Response.json(payload));
  if (url.hostname === "ryzyko.ios.gov.pl") {
    const match = /^\/v1\/point\/water\/(flood|flooding)\/risk\/rcp85\/2041$/.exec(url.pathname);
    assert.ok(match && request.method === "GET" && !url.search);
    const hazard = match[1];
    climateRequests.push(url.href);
    if (verificationLive && !sent.has(url.href)) {
      assert.ok(await budget.reserveRequest(url.href), "Wyczerpano budżet żądań do Klimada");
      sent.add(url.href);
      return page.command("Fetch.continueRequest", { requestId });
    }
    return json({
      info: { sector_id: "water", area_type: "gmina", danger_id: hazard,
        scenario: "rcp85", decade: "2041-2050", variable: "risk" },
      data: [{ area: "2862011", value: hazard === "flood" ? 1 : 2 }],
    });
  }
  if (Object.values(BACKENDS).some((item) => url.origin === item.baseUrl && url.pathname === item.healthPath)) return json({ ok: true });
  if (url.origin === BACKENDS.RCN.baseUrl) {
    const key = url.pathname + url.search;
    requests.rcn.push(key);
    return fulfill(requestId, await rcnDemo(key));
  }
  if (url.origin === BACKENDS.Oferty.baseUrl) {
    requests.oferty.push(url.pathname + url.search);
    return fulfill(requestId, await ofertyDemo(url.href));
  }
  if (url.hostname === "mapy.geoportal.gov.pl" && url.pathname.endsWith("/FeatureServer/0/query")) {
    requests.prg.push(url.href);
    return json({ spatialReference: { wkid: 4326 }, features: [
      { attributes: { teryt: "2862011" }, geometry: { rings: [polygon] } },
    ] });
  }
  if (url.hostname === "services.gugik.gov.pl" && url.pathname === "/uug/") {
    requests.uug.push(url.href);
    const address = url.searchParams.get("address");
    const streetName = address?.includes("Warszawska") ? "Aleja Warszawska" : null;
    const payload = { results: {
      a: { simc: "0964465", city: "Olsztyn", street: streetName, ulic: streetName && "38564", x: "600000", y: "600000" },
      b: { simc: "0140675", city: "Olsztyn", x: "500000", y: "400000" },
      c: { simc: "0469719", city: "Barczewko", x: "600000", y: "600000" },
      ...(address === "Barczewko, 4" && { d: { simc: "0469719", city: "Barczewko", ulic: null, number: "4", x: "600100", y: "600000" } }),
    } };
    if (address !== "Olsztyn") return json(payload);
    await sleep(220);
    await json(payload).catch((error) => {
      if (!/invalid interceptionid|invalid requestid|invalid request id/i.test(error.message)) throw error;
    });
    return;
  }
  if (url.hostname === "uldk.gugik.gov.pl") {
    requests.uldk.push(url.href);
    const body = url.searchParams.get("request") === "GetRegionByNameOrId"
      ? "0\n286201_1.0001|2862011|Obręb testowy|Olsztyn|Olsztyn"
      : "0\n" + parcelId + "|2862011|12/3|Olsztyn|Olsztyn|Obręb testowy|POLYGON((20.47 53.77,20.471 53.77,20.471 53.771,20.47 53.77))";
    return fulfill(requestId, new Response(body));
  }
  if (url.pathname === "/api/wfs") return json({ type: "FeatureCollection", features: [] });
  if (url.hostname === "integracja.gugik.gov.pl" && url.searchParams.get("REQUEST")?.toLowerCase() === "getfeatureinfo") {
    return fulfill(requestId, new Response("<FeatureCollection/>", { headers: { "Content-Type": "text/xml" } }));
  }
  if (url.origin === "https://mapy.geoportal.gov.pl" && url.pathname.startsWith(terrainPath)) {
    const service = url.pathname.slice(terrainPath.length);
    const query = url.searchParams;
    const layer = terrainLayers[service];
    assert.ok(Object.hasOwn(terrainLayers, service));
    assert.match(query.get("TILEMATRIX") ?? "", /^EPSG:2180:(?:[0-9]|1[0-2])$/);
    assert.match(query.get("TILEROW") ?? "", /^\d+$/);
    assert.match(query.get("TILECOL") ?? "", /^\d+$/);
    assert.equal(url.href, url.origin + terrainPath + service + "?" + new URLSearchParams({
      SERVICE: "WMTS", REQUEST: "GetTile", VERSION: "1.0.0", LAYER: layer, STYLE: "default",
      FORMAT: "image/jpeg", TILEMATRIXSET: "EPSG:2180", TILEMATRIX: query.get("TILEMATRIX"),
      TILEROW: query.get("TILEROW"), TILECOL: query.get("TILECOL"),
    }));
    mapRequests.add(url.href);
    if (terrainLive) {
      terrainRequests += 1;
      assert.ok(terrainRequests <= 100 && await budget.reserveRequest(url.href), "Wyczerpano budżet żądań WMTS");
      sent.add(url.href);
      return page.command("Fetch.continueRequest", { requestId });
    }
    const fill = service === "ShadedRelief" ? "#a5a5a5" : "#6e9873";
    const tile = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="' + fill + '"/></svg>';
    return fulfill(requestId, new Response(tile, { headers: { "Content-Type": "image/svg+xml" } }));
  }
  if (request.headers.Accept?.includes("image/") || request.headers.accept?.includes("image/")) {
    if (mapLayout) mapRequests.add(url.href);
    if (archiveScenario && url.pathname === "/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime") {
      return fulfill(requestId, new Response(null, { status: 404 }));
    }
    const tile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e7eeeb"/><path d="M0 256 256 0 M0 0H256V256" stroke="#c8d6cf" fill="none"/></svg>';
    return fulfill(requestId, new Response(tile, { headers: { "Content-Type": "image/svg+xml" } }));
  }
  errors.push("Nieobsłużone żądanie " + url.host + url.pathname);
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Network.loadingFailed") failedRequests.set(params.requestId, params);
    if (method === "Fetch.requestPaused") {
      void handle(params).catch(async (error) => {
        interceptionErrors.push({ error, networkId: params.networkId });
        await page.command("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }).catch(() => {});
      });
    }
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Network.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/#/start" });
  await check("id('voiv')?.options.length === 17 && document.querySelector('#start-map.leaflet-container')");
  if (dashboardLayout) {
    await check("twoColumns(document, '#start-form', '.shared-start-map')");
    assert.equal(await evaluate("document.querySelectorAll('#module-nav .module-link svg[aria-hidden=true]').length"), 8);
    assert.ok(await evaluate("document.querySelector('.site-header').offsetHeight < 60"));
  }
  if (mapLayout || preciseZoom) await evaluate(`(() => {
    window.layoutMaps = [];
    L.Map.addInitHook(function () { layoutMaps.push(this); });
    return true;
  })()`);
  if (mapLayout) await evaluate(`(() => {
    window.startFlights = [];
    const flyTo = L.Map.prototype.flyTo;
    L.Map.prototype.flyTo = function (...args) {
      if (this.getContainer().id === "start-map") {
        startFlights.push(this.getZoom());
        window.startMap = this;
      }
      return flyTo.apply(this, args);
    };
    return true;
  })()`);
  const startLayerSelect = "id('map-layers').querySelectorAll('select')";
  const changeStartBase = (index, value) => evaluate(`(${startLayerSelect}[${index}].value = "${value}",
    ${startLayerSelect}[${index}].dispatchEvent(new Event('change')))`);
  if (archiveScenario) {
    await changeStartBase(0, "archive");
    await check("id('map-layers').querySelector('[data-archive-status]').textContent.startsWith('Przybliż mapę')");
    assert.ok(![...mapRequests].some((url) => url.includes("HighResolutionTime")));
    await changeStartBase(1, "2004");
    await check("id('map-layers').querySelector('[data-archive-status]').textContent.includes('nie zwróciło zdjęć')");
    await changeStartBase(1, "2023");
  }
  await evaluate("change('voiv','28'), change('county','2862'), change('commune','2862011'), id('form').requestSubmit()");
  await check("id('map-caption').textContent.includes('Granica gminy') && document.querySelector('#start-map .leaflet-overlay-pane path')");
  if (verification) {
    await check("id('climate-result')?.textContent.includes('Podtopienia · 2/5')");
    assert.deepEqual(await evaluate("Array.from(id('climate-result').children, row => row.textContent).slice(1, 3)"),
      ["Powodzie · 1/5", "Podtopienia · 2/5"]);
    assert.doesNotMatch(await evaluate("id('climate-result').textContent"), /spełnia|próg|do sprawdzenia/i);
    assert.deepEqual(climateRequests.slice().sort(), [
      "https://ryzyko.ios.gov.pl/v1/point/water/flood/risk/rcp85/2041",
      "https://ryzyko.ios.gov.pl/v1/point/water/flooding/risk/rcp85/2041",
    ]);
  }
  if (mapLayout) await check("startFlights.length === 1 && startFlights[0] === 6");
  if (archiveScenario) {
    await check("id('map').querySelector('img.leaflet-tile-loaded[src*=\"HighResolutionTime\"]') && id('map-layers').querySelector('[data-archive-status]').textContent.includes('stan na wybrany okres')");
    assert.ok([...mapRequests].some((value) => {
      const url = new URL(value), query = url.searchParams;
      return url.origin + url.pathname === "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime"
        && query.get("request") === "GetMap" && query.get("time") === "2023-12-01"
        && query.get("layers") === "Image" && query.get("crs") === "EPSG:3857";
    }));
    await screenshot("start-archiwum");
  }
  if (startBasemaps) {
    const select = "id('map-layers').querySelector('select')";
    assert.deepEqual(await evaluate(`Array.from(${select}.options, opt => opt.value)`), basemapIds);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#module-nav .module-link'), link => link.textContent.trim())"), [
      "Start", "Analiza działki", "Analiza RCN", "Analiza cen ofertowych", "Rozkład nieruchomości podobnych",
      "Podobieństwo gmin", "Raport", "Narzędzia",
    ]);
    assert.equal(await evaluate(`(${select}).value`), "osm");
    assert.ok(await evaluate(`id('map-layers').querySelector('summary').textContent.trim() === 'Podkłady mapy'
      && id('map-layers').querySelectorAll('summary').length === 1
      && !id('map-layers').querySelector('input[type=checkbox]')
      && !id('map').querySelector('[class*=dzialki]')
      && id('map-layers').getBoundingClientRect().bottom <= id('map').getBoundingClientRect().top`));
    const setBase = (value) => evaluate(`(${select}).value = "${value}", (${select}).dispatchEvent(new Event('change'))`);
    const tile = (service) => `id('map').querySelector('img.leaflet-tile-loaded[src*="${service}/MapServer/tile/"]')`;
    await setBase("topographic");
    await check(tile("World_Topo_Map"));
    await evaluate("startMap.setView([53.785,20.422], 15, { animate: false }), true");
    const hasTerrainPixel = (selector, color) => `Array.from(document.querySelectorAll('${selector} .leaflet-tile-pane canvas.leaflet-tile-loaded'), tile => {
      const [r, g, b, a] = tile.getContext('2d').getImageData(128, 128, 1, 1).data;
      return a === 255 && ${color ? "(Math.abs(g - r) > 5 || Math.abs(g - b) > 5)" : "Math.abs(g - r) < 3 && Math.abs(g - b) < 3"};
    }).some(Boolean)`;
    await setBase("relief");
    await check(hasTerrainPixel("#start-map", false));
    await sleep(500);
    await screenshot("start-cieniowanie");
    await setBase("elevation");
    await check(hasTerrainPixel("#start-map", true));
    await check("id('map-layers').querySelector('.map-basemap-description').textContent.includes('spadku')");
    assert.ok(await evaluate("id('map').querySelector('.leaflet-overlay-pane path')"));
    assert.ok(await evaluate("id('map').querySelector('.leaflet-control-attribution').textContent.includes('Numeryczny Model Terenu')"));
    await sleep(500);
    await screenshot("start-podklady");
    await setBase("archive");
    await check("!id('map-layers').querySelectorAll('label')[1].hidden && id('map').querySelector('img.leaflet-tile-loaded[src*=\"HighResolutionTime\"]')");
    await setBase("osm");
    await check("id('map-layers').querySelectorAll('label')[1].hidden && id('map').querySelector('img.leaflet-tile-loaded[src*=\"tile.openstreetmap.org\"]')");
    assert.ok([...mapRequests].some((url) => url.startsWith("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/")));
    assert.ok(![...mapRequests].some((url) => url.includes("World_Light_Gray")));
    for (const service of Object.keys(terrainLayers)) {
      assert.ok([...mapRequests].some((value) => {
        const url = new URL(value);
        return url.pathname === terrainPath + service
          && url.search.endsWith("TILEMATRIX=EPSG%3A2180%3A9&TILEROW=140&TILECOL=363");
      }), service + ": brak oczekiwanego kafelka przy jeziorze Ukiel");
    }
  }
  await screenshot("obszar-desktop");
  await evaluate("go('gminy')");
  await check("part('gminy','target')?.value === 'Olsztyn' && !part('gminy','filters').disabled");
  await evaluate("part('gminy','form').requestSubmit()");
  await check("part('gminy','ranking').children.length === 20");
  if (dashboardLayout) {
    await check("twoColumns(document, '[data-gminy] aside', '[data-gminy] .dashboard-stack')");
    await evaluate("Array.from(part('gminy','ranking').querySelectorAll('input')).slice(0,2).forEach(input => input.click()), part('gminy','compare').click()");
    await check("!part('gminy','comparison').hidden && part('gminy','details').children.length === 2");
    await screenshot("pulpit-gminy");
  }
  await evaluate("go('rcn')");
  await check("rcn('gmina_mode')?.checked");
  assert.equal(requests.rcn.length, 0);
  await evaluate("rcn('searchBtn').click()");
  await check("rcn('status').textContent.includes('Transakcje:')");
  await leaveRcn();
  await check("part('oferty','submit')?.disabled === false && part('oferty','location').value === 'Olsztyn'");
  await evaluate("go('start')");
  await check("!id('submit')?.disabled && id('commune').value === '2862011'");
  await evaluate("change('voiv',''), change('mode','address'), change('place-query','Olsztyn','input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0140675') && Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change('place','0964465')");
  await check("Array.from(id('street').options).some(x => x.value === '38564')");
  await evaluate("id('form').requestSubmit()");
  await check("id('map-caption').textContent.includes('Punkt orientacyjny miejscowości') && !id('selection').textContent.includes('Warszawska')");
  if (mapLayout) await check("layoutMaps.at(-1).getZoom() === 13");
  await evaluate("change('street-filter','nieistniejaca ulica','input'), id('form').requestSubmit()");
  await check("id('street').disabled && id('status').textContent.includes('wyczyść filtr')");
  await evaluate("change('street-filter','UL swierk','input')");
  await check("id('street').options.length === 2 && id('street').options[1].textContent.includes('Świerkowa')");
  await evaluate("change('street-filter','al. warszawska','input')");
  await check("id('street').options.length === 2 && id('street').options[1].value === '38564'");
  await evaluate("id('street-filter').dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true}))");
  assert.equal(await evaluate("id('street').value"), "38564");
  await screenshot("filtrowanie-ulicy");
  await evaluate("id('form').requestSubmit()");
  await check("id('map-caption').textContent.includes('Punkt orientacyjny ulicy') && id('selection').textContent.includes('Warszawska')");
  if (dashboardLayout) await check(`(() => {
    const map = id('map');
    const point = map.querySelector('.leaflet-overlay-pane path')?.getBoundingClientRect();
    const bounds = map.getBoundingClientRect();
    return point?.width > 10 && Math.abs(point.left + point.width / 2 - bounds.left - bounds.width / 2) < 2;
  })()`);
  if (mapLayout) await check("startFlights.at(-1) === 13 && layoutMaps.at(-1).getZoom() === 16");
  await screenshot("adres-desktop");
  await evaluate("go('rcn')");
  await check("rcn('city')?.value === 'Olsztyn' && rcn('street').value.includes('Warszawska')");
  if (dashboardLayout) {
    assert.ok(await evaluate("twoColumns(rcn('map').getRootNode(), '.filters', '.results')"));
    assert.ok(await evaluate("rcn('pdfBtn').querySelector('.dashboard-icon')"));
    assert.equal(await evaluate("rcn('rcn-filters-title').nextElementSibling.className"), "shared-location-notice");
    await screenshot("pulpit-rcn");
  }
  if (mapLayout) {
    await check("rcn('map')._leaflet_id && layoutMaps.at(-1).getZoom() === 16");
    const center = await evaluate("layoutMaps.at(-1).getCenter()");
    const width = await evaluate("rcn('map').clientWidth");
    const height = await evaluate("rcn('map').clientHeight");
    assert.ok(width > 700 && height > 900, `Rozmiar mapy RCN: ${width} × ${height}`);
    mapSizes.rcn = { width, height };
    assert.ok(await evaluate("rcn('priceChart').getBoundingClientRect().top >= rcn('map').getBoundingClientRect().bottom"));
    assert.ok(await evaluate(`(() => {
      const filters = rcn('map').getRootNode().querySelector('.filters');
      const top = rcn('map').getBoundingClientRect().top;
      filters.scrollTop = 300;
      const stable = filters.scrollTop > 0 && rcn('map').getBoundingClientRect().top === top;
      filters.scrollTop = 0;
      return stable;
    })()`));
    await evaluate(`(() => {
      const panel = rcn('rcn-map-layers').querySelector('.shared-map-layer-panel');
      panel.open = true;
      const select = panel.querySelector('select');
      select.value = "archive";
      select.dispatchEvent(new Event("change"));
      const year = panel.querySelectorAll('select')[1];
      year.value = "2023";
      year.dispatchEvent(new Event("change"));
      return true;
    })()`);
    await check("rcn('map').querySelector('img.leaflet-tile-loaded[src*=\"HighResolutionTime\"]') && !rcn('rcn-map-layers').querySelector('input[type=checkbox], [data-planning-layer]')");
    assert.deepEqual(await evaluate("Array.from(rcn('rcn-map-layers').querySelector('select').options, option => option.value)"), basemapIds);
    assert.ok([...mapRequests].some((url) => url.includes("HighResolutionTime") && /time=2023-12-01/i.test(url)));
    assert.ok(![...mapRequests].some((url) => url.includes("KrajowaIntegracjaMiejscowychPlanow")));
    await evaluate("window.rcnStreetCenter = " + JSON.stringify(center));
    await evaluate("rcn('map').scrollIntoView({ block: 'start' })");
    await screenshot("wariant-a-rcn");
    await evaluate("scrollTo(0, 0)");
  }
  if (rcnTerrain) {
    for (const id of ["relief", "elevation"]) {
      await evaluate(`(() => {
        const select = rcn('rcn-map-layers').querySelector('select');
        select.value = "${id}";
        select.dispatchEvent(new Event('change'));
      })()`);
      await check(`[...rcn('map').querySelectorAll('canvas.leaflet-tile-loaded')].some(tile => {
        const { width, height } = tile.getBoundingClientRect();
        return width === 256 && height === 256;
      })`);
      await evaluate("rcn('map').scrollIntoView({ block: 'center' })");
      await screenshot("rcn-podklad-" + id);
    }
  }
  await evaluate("rcn('searchBtn').click()");
  await check("rcn('status').textContent.includes('Transakcje:')");
  if (rcnStreetScope) {
    await check("rcn('status').textContent.includes('Cała miejscowość')");
    await evaluate("rcn('whole_place').click(), rcn('searchBtn').click()");
    await check("rcn('status').textContent.includes('Transakcje:') && rcn('street').value.includes('Warszawska')");
    await screenshot("rcn-cala-miejscowosc");
    await evaluate("rcn('whole_place').click(), rcn('searchBtn').click()");
    await check("rcn('status').textContent.includes('Cała miejscowość')");
  }
  await leaveRcn();
  await check("part('oferty','location')?.value === 'Olsztyn' && !part('oferty','submit').disabled");
  await evaluate("part('oferty','form').requestSubmit()");
  await check("!part('oferty','results').hidden");
  if (dashboardLayout) {
    await check("twoColumns(document, '[data-oferty] aside', '[data-oferty] .oferty-results')");
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.oferty-empty')).display"), "none");
    await evaluate("part('oferty','offers').querySelector('input[type=checkbox]').click(), part('oferty','sourceDetails').open = true");
    await check("!part('oferty','export').disabled");
    await screenshot("pulpit-oferty");
  }
  await evaluate("go('podobne')");
  await check("document.querySelector('.similar-subject [data-field=status]')?.textContent.includes('Punkt orientacyjny ulicy')");
  await check("!document.querySelector('[data-part=comparisons] [data-field=form]').hidden");
  if (dashboardLayout) {
    await check("twoColumns(document, '.similar-panel', '.similar-map-card')");
    await screenshot("pulpit-podobne");
    await evaluate("go('raport')");
    await check("document.querySelector('[data-report-section=rcn]') && document.querySelector('[data-report-section=oferty]')");
    assert.ok(await evaluate("!document.querySelector('[data-report-section=gminy], [data-report-section=podobne]')"));
    assert.ok(await evaluate("twoColumns(document, '.combined-report aside', '.combined-grid') && document.querySelector('#combined-download svg')"));
    assert.equal(await evaluate("document.querySelector('[data-report-section=rcn]').dataset.reportState"), "empty");
    assert.equal(await evaluate("document.querySelector('[data-report-section=oferty]').dataset.reportState"), "partial");
    await screenshot("pulpit-raport");
  }
  if (mapLayout) {
    await check("document.querySelector('.similar-map img[src^=\"https://tile.openstreetmap.org/\"]')?.classList.contains('leaflet-tile-loaded')");
    // Leaflet rounds the pixel origin differently when the canvas dimensions are odd.
    const centerOffset = await evaluate("layoutMaps.at(-1).getCenter().distanceTo(window.rcnStreetCenter)");
    assert.ok(centerOffset < 2, `Różnica środków map: ${centerOffset} m`);
    assert.equal(await evaluate("layoutMaps.at(-1).getZoom()"), 16);
    assert.deepEqual(await evaluate("Array.from(document.querySelector('.shared-map-layer-panel select').options, option => option.value)"), basemapIds);
    assert.ok(await evaluate("!document.querySelector('.shared-map-layer-panel input[type=checkbox], .shared-map-layer-panel [data-planning-layer]')"));
    await evaluate("document.querySelector('.similar-map').scrollIntoView({ block: 'start' })");
    await screenshot("wariant-a-podobne");
  }
  await evaluate("go('start')");
  await check("!id('submit')?.disabled");
  await evaluate("change('street',''), id('form').requestSubmit()");
  await check("id('map-caption').textContent.includes('Punkt orientacyjny miejscowości') && !id('house').disabled && !id('house').value && !id('selection').textContent.includes('Warszawska')");
  await screenshot("cala-miejscowosc");
  await evaluate("change('mode','parcel')");
  await check("Array.from(id('district').options).some(x => x.value === '286201_1.0001')");
  await evaluate("change('parcel-id', '" + parcelId + "', 'input'), id('form').requestSubmit()");
  await check("id('map-caption').textContent.includes('Obrys działki')");
  await evaluate("go('dzialki')");
  await check("document.getElementById('dzialki-search-numer')?.value === '12/3' && document.querySelector('[class*=\"dzialki-selection-pane\"] path')");
  if (startBasemaps) {
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('input[name=dzialki-base-layer]'), option => option.value)"), basemapIds);
    assert.equal(await evaluate("document.querySelector('.dzialki-header h2').textContent"), "Analiza działki");
    await evaluate("document.querySelector('[data-base-layer=elevation]').click()");
    await check("document.querySelector('.dzialki-map .leaflet-tile-pane canvas.leaflet-tile-loaded') && document.querySelector('[data-planning-layer=mpzp]')");
    await evaluate("document.querySelector('[data-base-layer=elevation]').scrollIntoView({ block: 'center' }), true");
    await screenshot("analiza-dzialki-podklady");
    await evaluate("document.querySelector('[data-planning-layer=mpzp]').click()");
    await check("document.querySelector('.dzialki-planning-tile-mpzp img.leaflet-tile-loaded')");
    await screenshot("analiza-dzialki-podklady-i-warstwy");
  }
  if (dashboardLayout) {
    await check("twoColumns(document, '.dzialki-controls', '.dzialki-map-frame')");
    await evaluate(`(() => {
      const canvas = document.querySelector('.dzialki-map');
      const bounds = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new MouseEvent("contextmenu", {
        bubbles: true, cancelable: true, button: 2, clientX: bounds.left + 140, clientY: bounds.top + 100,
      }));
      return true;
    })()`);
    await check("!document.getElementById('dzialki-map-menu').hidden && document.querySelector('#dzialki-menu-select-parcel svg')");
    await screenshot("pulpit-dzialki");
  }
  if (mapLayout) {
    const parcelMap = await evaluate(`(() => {
      const map = document.querySelector('.dzialki-map.leaflet-container');
      return { width: map.clientWidth, height: map.clientHeight };
    })()`);
    mapSizes.dzialki = parcelMap;
    const rcnMap = mapSizes.rcn;
    assert.ok(rcnMap.width >= parcelMap.width && rcnMap.height >= parcelMap.height,
      `RCN ${rcnMap.width} × ${rcnMap.height}, Działki ${parcelMap.width} × ${parcelMap.height}`);
  }
  assert.equal(await evaluate("getComputedStyle(document.getElementById('dzialki-search-powiat').parentElement).display"), "none");
  await evaluate("go('podobne')");
  await check("document.querySelector('.similar-subject [data-field=status]')?.textContent.includes('" + parcelId + "')");
  await evaluate("document.getElementById('clear-location').click()");
  await check("!location.hash.includes('ctx=') && document.querySelector('[data-podobne] .shared-location-notice')?.textContent.includes('wymaga działki')");
  await evaluate("go('start')");
  await check("!id('submit')?.disabled");
  await evaluate("change('voiv','28'), change('county','2862'), change('commune','2862011'), change('place-query','Olsztyn','input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change('place','0964465'), id('form').requestSubmit()");
  await sleep(70);
  await evaluate("change('voiv','02')");
  await sleep(310);
  assert.equal(await evaluate("location.hash"), "#/start");
  assert.equal(await evaluate("id('commune').value"), "");
  await evaluate("change('voiv','28'), change('mode','address'), change('place-query','Barczewko','input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0469719')");
  await evaluate("change('place','0469719')");
  await check("id('street-filter').disabled && !id('submit').disabled && id('status').textContent.includes('Brak ulic')");
  await evaluate("id('form').requestSubmit()");
  await check("id('selection').textContent.includes('Barczewko') && location.hash.includes('ctx=')");
  await evaluate("change('house','4','input'), id('form').requestSubmit()");
  await check("id('selection').textContent.includes('Barczewko 4') && id('map-caption').textContent.includes('Punkt adresowy')");
  if (preciseZoom) {
    for (const route of ["dzialki", "rcn", "podobne", "start"]) await checkWheelZoom(route);
  }
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  if (touchTargets) {
    touchMeasurements = await evaluate(`Array.from(
      document.querySelectorAll('#module-nav a,#start-form button,#start-form select'),
      control => ({ label: control.textContent.trim().slice(0, 40), height: control.getBoundingClientRect().height })
    ).filter(control => control.height > 0)`);
    assert.ok(touchMeasurements.length >= 12);
    assert.ok(touchMeasurements.every(control => control.height >= 44), JSON.stringify(touchMeasurements));
  }
  if (dashboardLayout) {
    for (const route of ["oferty", "gminy", "raport", "rcn", "podobne"]) {
      await evaluate(`go("${route}")`);
      await check("document.querySelector('#module-view .dashboard-layout, [data-rcn]') && document.querySelector('[aria-current=page]').dataset.moduleLink === " + JSON.stringify(route));
      if (route === "rcn") await check("rcn('map')?._leaflet_id");
      assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Przewijanie poziome widoku " + route);
      assert.ok(await evaluate("document.querySelector('#module-nav').scrollWidth <= document.querySelector('#module-nav').clientWidth"), "Poziomy pasek zakładek");
      if (route === "oferty" || route === "gminy" || route === "raport") await screenshot("telefon-" + route);
    }
  }
  await page.command("Page.navigate", { url: origin + "/?start=demo#/start" });
  await check("!id('submit')?.disabled && document.querySelector('.shared-start-demo')");
  await evaluate("change('mode','parcel'), change('parcel-id','" + parcelId + "','input'), id('form').requestSubmit()");
  await check("id('map-caption').textContent.includes('Obrys działki')");
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await screenshot("dzialka-mobile");
  await evaluate("id('map').scrollIntoView({ block: 'center' })");
  await screenshot("mapa-mobile");

  if (previewOrigin) {
    await page.command("Page.navigate", { url: previewOrigin + "/start-layouts.html" });
    await check("document.getElementById('shell')?.dataset.layout === 'desk'");
    assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
    await screenshot("kompozycja-mobile");
    await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    for (const layout of ["desk", "strip", "inspect"]) {
      await evaluate(`document.querySelector('input[value="${layout}"]').click()`);
      await check(`document.getElementById('shell')?.dataset.layout === "${layout}"`);
      await screenshot("kompozycja-" + layout);
    }
  }

  const searches = requests.rcn.map((path) => new URL(path, BACKENDS.RCN.baseUrl));
  assert.equal(searches.length, rcnStreetScope ? 4 : 2);
  assert.equal(searches[0].pathname, "/api/search");
  assert.equal(searches[0].searchParams.get("area_admin_level"), "gmina");
  assert.equal(searches[0].searchParams.get("gmina_teryt6"), "286201");
  assert.equal(searches[0].searchParams.get("street"), null);
  assert.equal(searches[1].searchParams.get("city"), "Olsztyn");
  assert.equal(searches[1].searchParams.get("teryt"), "286201");
  assert.match(searches[1].searchParams.get("street"), /Warszawska/);
  if (rcnStreetScope) {
    assert.equal(searches[2].searchParams.get("city"), "Olsztyn");
    assert.equal(searches[2].searchParams.get("teryt"), "286201");
    assert.equal(searches[2].searchParams.get("street"), null);
    assert.match(searches[3].searchParams.get("street"), /Warszawska/);
  }
  // RCN samo pobiera oferty bez filtra powierzchni do porównania z transakcjami.
  const offers = requests.oferty.filter((path) => !path.includes("&area=100000&"));
  assert.equal(offers.length, 1, requests.oferty.join("\n"));
  assert.match(offers[0], /^\/api\/live\/combined\?location=Olsztyn&teryt=2862011&simc=0964465&area=/);
  assert.ok(requests.uldk.some((url) => url.includes("GetParcelById&id=286201_1.0001.12%2F3")));
  for (const { error, networkId } of interceptionErrors) {
    if (!isCanceledFixtureInterception(error, failedRequests.get(networkId))) errors.push(error.message);
  }
  assert.deepEqual(errors, []);
  let publicMap = [];
  if (publicFlag) {
    verifyPublic = true;
    const { result } = await page.command("Runtime.evaluate", {
      expression: `Promise.all(${JSON.stringify(publicUrls)}.map(async (url) => {
        try {
          const result = await fetch(url, {signal: AbortSignal.timeout(10000)});
          return [new URL(url).host, result.status];
        } catch (error) { return [new URL(url).host, error.name]; }
      }))`, awaitPromise: true, returnByValue: true,
    }, 15_000);
    publicMap = result.value;
  }
  await writeFile(join(output, "result.json"), JSON.stringify({
    requests, sentToExternalServices: sent.size, publicMap,
    ...(touchTargets && { touchMeasurements }),
    ...(mapLayout && { mapSizes, distinctMapRequests: mapRequests.size }),
    ...(startBasemaps && { terrainRequests, terrainUrls: [...mapRequests].filter((url) => url.includes(terrainPath)) }),
    ...(preciseZoom && { wheelResults }),
  }, null, 2));
  if (publicFlag) console.log("Publiczne usługi GUGiK z poziomu Edge:", publicMap);
  console.log("PASS " + task + ". " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  previewServer?.close();
  await budget.close();
}
