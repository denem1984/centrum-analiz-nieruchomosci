import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { addressPoint, addressUrl } from "../app/js/location/start-client.js";
import { buildMapClickFeatureInfoUrl } from "../app/js/modules/dzialki/egib-layers.js";
import { KIEG_ENDPOINT } from "../app/js/modules/dzialki/egib.js";
import { PLANNING_LAYERS } from "../app/js/modules/dzialki/planning-services.js";
import { nationalPointPlans } from "../app/js/modules/dzialki/mpzp-municipal.js";
import { addressCandidates, parcelFromResponse, similarUrls } from "../app/js/modules/podobne/client.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { isAllowedPlanningRequest } from "./planning-allowlist.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, flag, browserPath, confirmBackends, mode] = process.argv.slice(2);
const olsztynMpzp = mode === "--olsztyn-mpzp";
const olsztynDetails = mode === "--olsztyn-details" || olsztynMpzp;
assert.ok(headed === "--headed" && flag === "--browser" && browserPath && confirmBackends === "--live-public-get" && (!mode || olsztynDetails),
  'Użycie: node scripts/m10-planning-similar.mjs --headed --browser "ścieżka do Edge" --live-public-get [--olsztyn-details|--olsztyn-mpzp]');
const task = olsztynMpzp ? "mpzp-popup-olsztyn" : olsztynDetails ? "olsztyn-planning-details" : "m10-planning-similar";
const dir = resolve(".local-results", task);
await mkdir(dir, { recursive: true });
const output = await mkdtemp(join(dir, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
if (!await budget.reserveLaunch()) { await budget.close(); throw new Error("Wyczerpano budżet Edge."); }

const city = "Olsztyn";
const teryt = "2862011";
const simc = "0964465";
const place = { name: city, simc7: simc, terc7: teryt };
const street = { name: "Plac Jana Pawła II", number: "1", ulic5: "37496", simc7: simc };
const townHall = addressUrl(place, street);
const urls = similarUrls();
// Public addresses of the Museum of Warmia and Mazury and the Jaracz Theatre.
const addresses = ["Olsztyn, Zamkowa 2", "Olsztyn, 1 Maja 4"];
const comparisonStreetCodes = ["25547", "11926"];
const fixedRequests = new Map([
  [townHall, "uug-subject"],
  ...addresses.map((address, index) => [urls.address(address), "uug-" + (index + 1)]),
  [BACKENDS.Dzialki.baseUrl + BACKENDS.Dzialki.healthPath, "health-dzialki"],
  [BACKENDS.Podobne.baseUrl + BACKENDS.Podobne.healthPath, "health-podobne"],
  [urls.counties(), "county"], [urls.communes("2862"), "commune"], [urls.regions(teryt), "region"],
]);
const activeLayers = olsztynMpzp ? ["mpzp"] : olsztynDetails ? ["mpzp", "pogAdopted"] : ["mpzp", "pogAdopted", "pogDraftRu", "pogDraftGugik"];
const limits = { mpzp: 14, pogAdopted: olsztynDetails ? 65 : 28, pogDraftRu: 28, pogDraftGugik: 28, emapaMap: 28, kiegu: 10,
  prg: 24, cityMap: 24, registry: 12, cityCap: 8, cityInfo: 4, nationalInfo: 4,
  "health-dzialki": 2, "health-podobne": 2 };
const requests = new Map();
const sent = new Map();
const outcomes = [];
const errors = [];
const observedParcelIds = new Set();
let subject;
let parcelId;
let planningPoint;

// Use the bundled projection for geocoding. Distances below are computed independently.
const proj = createRequire(import.meta.url)("../app/vendor/dzialki/proj4-2.9.0/proj4.js");
proj.defs("EPSG:2180", "+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
const project = point => proj("EPSG:2180", "EPSG:4326", point);
const server = createStaticServer({ cspReportOnly: olsztynMpzp });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const child = spawn(chooseBrowserPath({ explicitPath: browserPath }), buildBrowserLaunchArgs({
  headed: true, profile: join(output, "profile"),
}).concat("--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"), { stdio: "ignore" });
let browser;
let page;

function near(lat, lng, mapCenter = false) {
  if (olsztynDetails && planningPoint) {
    // At locality zoom a 1024 px tile can extend several kilometres past the point.
    const range = mapCenter ? (olsztynMpzp ? .04 : .007) : .0002;
    return Math.abs(lat - planningPoint.lat) < range && Math.abs(lng - planningPoint.lon) < range;
  }
  const point = subject ?? { lat: 53.778, lon: 20.48 };
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat - point.lat) < .02 && Math.abs(lng - point.lon) < .025;
}

function sameQuery(left, right) {
  return JSON.stringify([...left.searchParams].sort()) === JSON.stringify([...right.searchParams].sort());
}

function publicRoute(url) {
  if (fixedRequests.has(url.href)) return fixedRequests.get(url.href);
  if (parcelId && url.href === urls.parcel(parcelId)) return "parcel";
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
  const q = url.searchParams;
  const bbox = q.get("BBOX")?.split(",").map(Number);
  if (["integracja.gugik.gov.pl", "integracja01.gugik.gov.pl", "integracja02.gugik.gov.pl"].includes(url.hostname)
      && url.pathname === new URL(KIEG_ENDPOINT).pathname && bbox?.length === 4) {
    const [left, bottom, right, top] = bbox;
    const lat = (bottom + top) / 2, lng = (left + right) / 2;
    const canonical = new URL(buildMapClickFeatureInfoUrl({ lat, lng }));
    canonical.searchParams.set("BBOX", q.get("BBOX"));
    return near(lat, lng, true) && Math.abs(right - left - .0024) < 1e-8 && Math.abs(top - bottom - .0024) < 1e-8
      && sameQuery(url, canonical) ? "kiegu" : null;
  }
  if (!isAllowedPlanningRequest(url.href, "GET")) return null;
  if (olsztynMpzp) {
    if (url.pathname === "/eziudp/api.php" && q.get("teryt") === teryt.slice(0, 6)) return "registry";
    if (url.pathname.endsWith("/0/query") && q.get("inSR") === "3857") {
      const { xmin, ymin, xmax, ymax } = JSON.parse(q.get("geometry"));
      return near(Math.atan(Math.sinh((ymin + ymax) / 2 / 6378137)) * 180 / Math.PI,
        (xmin + xmax) / 2 / 6378137 * 180 / Math.PI, true) ? "prg" : null;
    }
    if (url.hostname === "msipmo.olsztyn.eu" && q.get("REQUEST") === "GetCapabilities") return "cityCap";
    if (url.hostname === "msipmo.olsztyn.eu" && q.get("request") === "GetMap") {
      const [left, bottom, right, top] = q.get("bbox").split(",").map(Number);
      return near((bottom + top) / 2, (left + right) / 2, true) ? "cityMap" : null;
    }
    if (q.get("REQUEST") === "GetFeatureInfo" && bbox && near((bbox[1] + bbox[3]) / 2, (bbox[0] + bbox[2]) / 2)) {
      if (url.hostname === "msipmo.olsztyn.eu") return "cityInfo";
      if (url.origin + url.pathname === PLANNING_LAYERS.mpzp.url) return "nationalInfo";
    }
  }
  if (url.hostname === "rejestr-urbanistyczny.gov.pl" && q.get("REQUEST") === "GetFeatureInfo") {
    const [bottom, left, top, right] = bbox;
    if (!near((bottom + top) / 2, (left + right) / 2)) return null;
    return url.pathname.includes("wms-mpzp") ? "ruMpzpInfo" : "ruPogInfo";
  }
  if (url.origin === BACKENDS.Dzialki.baseUrl) {
    if (url.pathname === "/api/dzinfo") return observedParcelIds.has(q.get("id")) ? "dzinfo" : null;
    if (!near(Number(q.get("lat")), Number(q.get("lon")))) return null;
    if (url.pathname === "/api/mpzp-info") return "mpzp-ru";
    return q.get("teryt") === teryt.slice(0, 6) ? "mpzp-gmina" : null;
  }
  if (url.hostname === "wms.e-mapa.net" && url.pathname === "/cgi-bin/pog/" + teryt.slice(0, 6)) {
    return { GetMap: "emapaMap", GetCapabilities: "emapaCap", GetFeatureInfo: "emapaInfo" }[q.get("REQUEST")];
  }
  if (q.get("REQUEST") === "GetFeatureInfo" && url.origin + url.pathname === PLANNING_LAYERS.pogDraftGugik.url) return "draftInfo";
  if (q.get("request") === "GetMap") return activeLayers.find(id => {
    const layer = PLANNING_LAYERS[id];
    return layer.url === url.origin + url.pathname && q.get("layers") === layer.layers;
  });
  return null;
}

async function intercept({ requestId, networkId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin && ["GET", "HEAD"].includes(request.method)) return page.command("Fetch.continueRequest", { requestId });
  if (request.method === "GET") {
    if (url.origin === BACKENDS.Dzialki.baseUrl && url.pathname === "/api/dzinfo") {
      // The application and CDP read the same KIEG response on separate event queues.
      await until(() => observedParcelIds.has(url.searchParams.get("id")), "Brak identyfikatora KIEG.", 2500).catch(() => {});
    }
    const source = publicRoute(url);
    if (source && (sent.get(source) ?? 0) < (limits[source] ?? 2)) {
      sent.set(source, (sent.get(source) ?? 0) + 1);
      if (!await budget.reserveRequest(url.href)) return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
      if (networkId) {
        const record = { source, networkId, point: source === "cityInfo" ? url.searchParams.get("BBOX") : undefined };
        requests.set(networkId, record);
      }
      return page.command("Fetch.continueRequest", { requestId });
    }
    // Neutral base tiles leave the live planning layer visible and keep the probe focused.
    if ((request.headers.Accept ?? request.headers.accept ?? "").includes("image/") && !source) {
      const image = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8ece8"/></svg>';
      return page.command("Fetch.fulfillRequest", { requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "image/svg+xml" }, { name: "Access-Control-Allow-Origin", value: "*" }],
        body: Buffer.from(image).toString("base64") });
    }
  }
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

async function receive({ method, params }) {
  if (method === "Fetch.requestPaused") return intercept(params);
  const record = requests.get(params.requestId);
  if (!record) return;
  if (method === "Network.responseReceived") Object.assign(record, { http: params.response.status, mime: params.response.mimeType });
  if (method === "Network.responseReceivedExtraInfo" && !record.http) record.http = params.statusCode;
  if (method === "Network.loadingFailed") record.error = params.corsErrorStatus ? "CORS" : params.errorText;
  if (method === "Network.loadingFinished" && (record.http === 200 || record.source === "kiegu")) {
    try {
      const { body, base64Encoded } = await page.command("Network.getResponseBody", { requestId: params.requestId });
      record.body = body;
      record.base64 = base64Encoded;
      if (record.source === "kiegu") {
        const xml = base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body;
        const value = xml.match(/<Attribute\b[^>]*\bName\s*=\s*["']Identyfikator działki["'][^>]*>([\s\S]*?)<\/Attribute\s*>/i)?.[1]
          ?.replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
        if (/^286201_1\.\d{4}\.[0-9A-Za-z./-]{1,32}$/.test(value ?? "")) {
          observedParcelIds.add(value);
          parcelId ??= value;
        }
      }
    } catch { record.error = "Brak treści w CDP"; }
  }
}

function response(source) {
  const row = Array.from(requests.values()).find(record => record.source === source && record.http === 200 && record.body);
  if (!row) return null;
  return row.base64 ? Buffer.from(row.body, "base64").toString("utf8") : row.body;
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(async () => {
      const root = document.querySelector('[data-podobne]');
      const part = name => root?.querySelector('[data-part="' + name + '"]');
      const field = (index, name) => root?.querySelectorAll('[data-property]')[index]?.querySelector('[data-field="' + name + '"]');
      const change = (element, value, event = 'change') => {
        element.value = value; element.dispatchEvent(new Event(event, {bubbles: true}));
      };
      const hasOption = (name, index, value) => [...(field(index, name)?.options ?? [])].some(option => option.value === value);
      return (${expression});
    })()`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error("Nie udało się odczytać stanu aplikacji w przeglądarce.");
  return result.value;
}

async function until(action, message, timeout = 22000) {
  const finish = Date.now() + timeout;
  do {
    const result = await action();
    if (result) return result;
    await delay(250);
  } while (Date.now() < finish);
  throw new Error(message);
}

async function capture(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function step(name, work) {
  try { outcomes.push({ name, pass: true, ...await work() }); }
  catch (error) {
    outcomes.push({ name, pass: false, error: error.message });
    process.exitCode = 1;
  }
  console.log(JSON.stringify(outcomes.at(-1)));
}

async function imageStatus(source, startAt = 0) {
  const rows = [...requests.values()].slice(startAt).filter(record => record.source === source && record.http === 200 && record.base64);
  let images = 0;
  let visible = 0;
  for (const row of rows) {
    if (!row.mime?.startsWith("image/")) continue;
    const opaque = await evaluate(`(async () => {
      const bytes = Uint8Array.from(atob(${JSON.stringify(row.body)}), char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], {type: 'image/png'}));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      image.close();
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    })()`).catch(() => null);
    if (opaque !== null) images += 1;
    if (opaque) visible += 1;
  }
  return { images, visible };
}

function distance(from, to) {
  const rad = value => value * Math.PI / 180;
  const [lat1, lon1] = from.map(rad), [lat2, lon2] = to.map(rad);
  const a = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

function label(meters) {
  return "Odległość: " + (meters < 1000 ? Math.round(meters) + " m"
    : new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 1 }).format(meters / 1000) + " km");
}

try {
  const { port, version } = await waitForDebugger(join(output, "profile"), child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = event => {
    if (event.method === "Runtime.exceptionThrown") errors.push("Wyjątek JavaScript");
    void receive(event).catch(() => {
      errors.push("Błąd przechwytywania");
      if (event.method === "Fetch.requestPaused") void page.command("Fetch.failRequest", {
        requestId: event.params.requestId, errorReason: "BlockedByClient",
      }).catch(() => {});
    });
  };
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Network.enable", { maxTotalBufferSize: 64000000, maxResourceBufferSize: 6000000 });
  await page.command("Network.setCacheDisabled", { cacheDisabled: true });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  if (olsztynMpzp) {
    const response = await fetch(origin);
    assert.ok(response.headers.has("content-security-policy-report-only"));
    assert.equal(response.headers.has("content-security-policy"), false);
  }
  await page.command("Page.navigate", { url: origin + "/#/start" });
  await until(() => evaluate("document.querySelector('#start-map.leaflet-container')"), "Start nie jest gotowy.");
  const addressData = await evaluate(`fetch(${JSON.stringify(townHall)}, { credentials:"omit", signal:AbortSignal.timeout(15000) })
    .then(result => result.json())`);
  subject = addressPoint(addressData, place, street, project);
  assert.ok(subject, "UUG nie zwrócił dokładnego punktu urzędu.");
  const location = {
    version: "2", source: "start", kind: "adres", match: "exact",
    voivodeship: { code: "28", name: "warmińsko-mazurskie" },
    powiat: { code: "2862", name: city }, gmina: { terc7: teryt, name: city, kind: 1 },
    place,
  };
  const { encoded, reason } = encodeContext({ ...location, street, point: subject });
  assert.ok(encoded, reason);

  async function checkPlanning(name, ctx, expected) {
    const requestStart = requests.size;
    await page.command("Page.navigate", { url: origin + "/#/dzialki?ctx=" + ctx });
    await until(() => evaluate("document.querySelector('.dzialki-map.leaflet-container')"), "Mapa Działek nie wystartowała.");
    await evaluate(`(() => {
      document.querySelector('[data-layer-group="planning"]').open = true;
      for (const selector of ["#dzialki-layer-numbers", "#dzialki-layer-parcels"]) {
        const input = document.querySelector(selector);
        if (input?.checked) input.click();
      }
      for (const id of ${JSON.stringify(activeLayers)}) {
        const input = document.querySelector('[data-planning-layer="' + id + '"]');
        if (!input.checked) input.click();
      }
      const map = document.querySelector('.dzialki-map');
      const bounds = map.getBoundingClientRect();
      map.dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true, clientX:bounds.x+bounds.width/2, clientY:bounds.y+bounds.height/2}));
    })()`);
    const sections = await until(() => evaluate(String.raw`(() => {
      const list = [...document.querySelectorAll('.dzialki-planning-popup section')];
      return list.length > 0 && list.every(section => section.dataset.state !== 'loading') ? list.map(section => ({
        title: section.querySelector('h4').textContent, state: section.dataset.state,
        summary: section.textContent.replace(/\s+/g, ' ').slice(0, 1200),
      })) : null;
    })()`), "Popup nie zakończył pobierania w 95 s.", 95000);
    assert.equal(sections.length, olsztynMpzp ? 1 : olsztynDetails ? 2 : 3);
    const layers = await until(() => evaluate(`(() => {
      const enabled = ${JSON.stringify(activeLayers)}.map(id => document.querySelector('[data-planning-status="' + id + '"]'));
      return enabled.every(node => node && node.dataset.state !== 'loading')
        ? enabled.map(node => ({ id: node.dataset.planningStatus, state: node.dataset.state, summary: node.textContent }))
        : null;
    })()`), "Warstwy nie zakończyły pobierania w 45 s.", 45000);
    const tiles = await Promise.all([...activeLayers, ...(olsztynMpzp ? ["cityMap"] : ["emapaMap"])]
      .map(async id => [id, await imageStatus(id, olsztynMpzp ? requestStart : 0)]));
    await capture(name);
    let municipal;
    if (olsztynMpzp) {
      const local = [...requests.values()].slice(requestStart).find(record => record.source === "cityInfo" && record.http === 200 && record.body);
      assert.ok(local, "Brak odpowiedzi punktowej miejskiego WMS.");
      const plans = nationalPointPlans(local.base64 ? Buffer.from(local.body, "base64").toString("utf8") : local.body);
      const [west, south, east, north] = local.point.split(",").map(Number);
      municipal = { point: { lat: (south+north)/2, lng: (west+east)/2 }, plans };
      if (name === "ratusz") assert.equal(plans.length, 0);
      else {
        assert.ok(plans[0]?.zone, "WMS miasta nie podał przeznaczenia dla klikniętego punktu.");
        assert.ok(sections[0].summary.includes(plans[0].zone), sections[0].summary);
      }
    }
    if (expected) {
      assert.ok([expected.mpzpState].flat().includes(sections[0].state), sections[0].summary);
      assert.match(sections[0].summary, expected.mpzp);
      if (expected.pog) {
        assert.equal(sections[1].state, "ready", sections[1].summary);
        assert.match(sections[1].summary, expected.pog);
        assert.equal(sent.has("emapaCap"), false, "Olsztyn nie powinien odpytywać e-mapy o POG.");
        assert.match(layers.find(layer => layer.id === "pogAdopted").summary, /Dane Olsztyna z Rejestru Urbanistycznego/);
      }
    }
    return { sections, layers, tiles: Object.fromEntries(tiles), parcelIdentified: Boolean(parcelId), municipal };
  }

  async function checkSimilarAddresses() {
    await page.command("Page.navigate", { url: origin + "/#/podobne?ctx=" + encoded });
    await until(() => evaluate("part('map')?.classList.contains('leaflet-container') && field(1,'address')"), "Podobne nie wystartował.");
    for (const [index, address] of addresses.entries()) {
      const card = index + 1;
      await evaluate(`change(field(${card},'address'), ${JSON.stringify(address)}, 'input'), field(${card},'form').requestSubmit()`);
    }
    const distances = [];
    let candidateSelections = 0;
    for (let card = 1; card <= addresses.length; card += 1) {
      const body = await until(() => response("uug-" + card), "Brak publicznej odpowiedzi dla adresu porównawczego.");
      const data = JSON.parse(body);
      const values = Object.values(data.results ?? {});
      const house = addresses[card - 1].split(" ").at(-1);
      const points = values.filter(row => row.simc === simc && row.ulic === comparisonStreetCodes[card - 1]
        && String(row.number) === house && row.x != null && row.y != null)
        .map(row => project([Number(row.x), Number(row.y)]).reverse());
      assert.ok(points.length, "Brak oznaczonego punktu adresowego.");
      await until(() => evaluate(`!field(${card},'locate')?.disabled`), "Lista adresów nie jest gotowa.");
      if (await evaluate(`!field(${card},'candidates')?.hidden`)) {
        const exact = addressCandidates(data, project).findIndex(({ point }) => points.some(candidate =>
          Math.abs(point[0] - candidate[0]) + Math.abs(point[1] - candidate[1]) < 1e-9));
        assert.ok(exact >= 0, "Lista nie zawiera właściwego punktu adresowego.");
        await evaluate(`field(${card},'candidates').querySelectorAll('button')[${exact}].click()`);
        candidateSelections += 1;
      }
      const rendered = await until(() => evaluate(`field(${card},'distance')?.textContent.endsWith('—') ? null : field(${card},'distance')?.textContent`),
        "Brak obliczonej odległości w Podobnych.");
      assert.ok(points.some(point => rendered === label(distance([subject.lat, subject.lon], point))), "Niezgodna odległość na karcie.");
      distances.push(rendered);
    }
    assert.equal(await evaluate("root.querySelectorAll('.similar-pin').length"), 3);
    return { distances, candidateSelections };
  }

  async function checkSimilarParcel() {
    assert.ok(parcelId, "KIEG nie zwrócił numeru do próby wyszukiwania działki.");
    await evaluate("change(field(3, 'type'), 'parcel')");
    await until(() => evaluate("hasOption('county', 3, '2862')"), "Brak powiatu w API Podobnych.", 42000);
    await evaluate("change(field(3, 'county'), '2862')");
    await until(() => evaluate(`hasOption('commune', 3, ${JSON.stringify(teryt)})`), "Brak gminy w API Podobnych.", 38000);
    await evaluate(`change(field(3, 'commune'), ${JSON.stringify(teryt)})`);
    const at = parcelId.lastIndexOf(".");
    const region = parcelId.slice(0, at), number = parcelId.slice(at + 1);
    await until(() => evaluate(`hasOption('region', 3, ${JSON.stringify(region)})`), "Brak obrębu w API Podobnych.", 38000);
    await evaluate(`change(field(3,'region'), ${JSON.stringify(region)}),
      change(field(3,'number'), ${JSON.stringify(number)}, 'input'), field(3,'form').requestSubmit()`);
    const body = await until(() => response("parcel"), "Brak tekstowej odpowiedzi ULDK przez API Podobnych.", 38000);
    const parcel = parcelFromResponse(body, parcelId);
    assert.ok(parcel, "Odpowiedź nie zawiera dokładnie wybranej działki z geometrią.");
    const distanceValue = label(distance([subject.lat, subject.lon], parcel.point));
    await until(() => evaluate(`field(3,'distance')?.textContent === ${JSON.stringify(distanceValue)}`), "Brak prawidłowej odległości działki.");
    await evaluate(`(() => {
      for (const id of ['lines', 'labels']) {
        if (!part(id).checked) part(id).click();
      }
    })()`);
    assert.equal(await evaluate("root.querySelectorAll('.similar-pin').length"), 4);
    assert.equal(await evaluate("root.querySelectorAll('.similar-map-label.distance').length"), 3);
    return { distance: distanceValue, markers: 4, distanceLabels: 3 };
  }

  if (olsztynDetails) {
    planningPoint = subject;
    await step("ratusz", () => checkPlanning("ratusz", encoded, olsztynMpzp
      ? { mpzpState: ["empty", "incomplete"], mpzp: /Gminny WMS nie wskazał planu w klikniętym punkcie/ }
      : { mpzpState: "empty", mpzp: /nie zwróciły szczegółów/, pog: /92SU.*63 m/ }));
    planningPoint = { lat: 53.78447, lon: 20.49702, crs: "EPSG:4326", role: "place" };
    parcelId = null;
    observedParcelIds.clear();
    const station = encodeContext({ ...location, kind: "miejscowosc", point: planningPoint });
    assert.ok(station.encoded, station.reason);
    await step("dworzec", () => checkPlanning("dworzec", station.encoded, olsztynMpzp
      ? { mpzpState: ["ready", "incomplete"], mpzp: /DWORCA GŁÓWNEGO.*XLVI\/757\/13.*Przeznaczenie we wskazanym punkcie/i }
      : { mpzpState: "ready", mpzp: /DWORCA GŁÓWNEGO/i, pog: /POG – strefa: 11SK/ }));
  } else {
    await step("planowanie", () => checkPlanning("planowanie", encoded));
    await step("podobne-adresy", checkSimilarAddresses);
    await step("podobne-dzialka", checkSimilarParcel);
    await capture("podobne");
  }
} finally {
  const statuses = Array.from(requests.values(), ({ source, http, mime, error }) => ({ source, http, mime, error }));
  await writeFile(join(output, "result.json"), JSON.stringify({ outcomes, errors, sent: Object.fromEntries(sent), statuses }, null, 2));
  console.log("Wyniki lokalne: " + output);
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  await budget.close();
}
