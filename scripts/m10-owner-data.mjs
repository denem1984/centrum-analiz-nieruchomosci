import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { normalizeResults } from "../app/js/modules/oferty/results.js";
import { prepareRcnRecords } from "../app/js/modules/rcn/records.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, flag, edge, only, location] = process.argv.slice(2);
const testLocations = {
  Olsztyn: { teryt: "2862011", simc: "0964465", voivodeship: "warmińsko-mazurskie" },
  "Elbląg": { teryt: "2861011", simc: "0932703", voivodeship: "warmińsko-mazurskie" },
  Warszawa: { teryt: "1465011", simc: "0918123", voivodeship: "mazowieckie" },
};
assert.ok(headed === "--headed" && flag === "--browser" && edge
    && (!only || ["rcn", "oferty", "--otodom", "--otodom-history"].includes(only))
    && (!location || (only === "--otodom-history" && Object.hasOwn(testLocations, location))),
  'Użycie: node scripts/m10-owner-data.mjs --headed --browser "ścieżka do Edge" [rcn|oferty|--otodom|--otodom-history [Elbląg|Warszawa]]');
const checkHistory = only === "--otodom-history";
const checkOtodom = only === "--otodom" || checkHistory;
const browserPath = chooseBrowserPath({ explicitPath: edge });
assert.ok(browserPath);
const city = location ?? "Olsztyn";
const { teryt, simc, voivodeship } = testLocations[city];
const { encoded, reason } = encodeContext({
  version: "2", source: "start", kind: "miejscowosc", match: "exact",
  voivodeship: { code: teryt.slice(0, 2), name: voivodeship },
  powiat: { code: teryt.slice(0, 4), name: city }, gmina: { terc7: teryt, name: city, kind: 1 },
  place: { name: city, simc7: simc, terc7: teryt },
});
assert.ok(encoded, reason);

const task = checkHistory ? "m10-otodom-history" : checkOtodom ? "m10-otodom" : "m10-owner-data";
const profiles = resolve(".local-results", task);
await mkdir(profiles, { recursive: true });
const profile = await mkdtemp(join(profiles, "profile-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
if (!await budget.reserveLaunch()) { await budget.close(); throw new Error("Wyczerpano budżet odbioru."); }

const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const child = spawn(browserPath, [...buildBrowserLaunchArgs({ headed: true, profile }), "--inprivate"], { stdio: "ignore" });
let browser;
let page;
let active;
let externalErrors = 0;
const sent = {};
const requests = new Map();
const modes = {
  locales: { tab: "lokale", layer: "lokale", land: "land_only", mean: "Średnia cena/m²" },
  unbuilt: { tab: "grunt_niezabudowany", layer: "dzialki", land: "unbuilt_land", mean: "Średnia cena/m² gruntu niezabudowanego" },
  built: { tab: "grunt_zabudowany", layer: "dzialki", land: "built_land", mean: "Średnia pomocnicza cena/m² (z gruntem)" },
};
const search = { location: city, teryt, simc, area: 62, tolerance: 20, radius: 0, propertyType: "mieszkanie" };
const rcnOrigin = new URL(BACKENDS.RCN.baseUrl).origin;
const offersOrigin = new URL(BACKENDS.Oferty.baseUrl).origin;

function matches(url, run) {
  const query = url.searchParams;
  if (run.key === "oferty") {
    return url.origin === offersOrigin && url.pathname === "/api/live/combined"
      && [...query].length === Object.keys(search).length
      && Object.entries(search).every(([key, value]) => query.get(key) === String(value));
  }
  return url.origin === rcnOrigin && url.pathname === "/api/search"
    && query.get("city") === city && query.get("teryt") === teryt.slice(0, 6)
    && query.get("layer") === run.mode.layer && query.get("land_record_mode") === run.mode.land
    && query.get("date_from") === run.from && query.get("date_to") === run.to
    && query.get("area_mode") === "none" && query.get("use_radius") === "false"
    && query.get("similar_mode") === "false" && !query.has("street");
}

async function intercept({ requestId, networkId, request }) {
  const url = new URL(request.url);
  if (url.origin === origin && ["GET", "HEAD"].includes(request.method)) {
    return page.command("Fetch.continueRequest", { requestId });
  }
  const run = active;
  if (run && request.method === "GET" && matches(url, run) && !sent[run.key] && networkId) {
    sent[run.key] = 1;
    if (await budget.reserveRequest(url.href)) {
      requests.set(networkId, run);
      run.started = Date.now();
      return page.command("Fetch.continueRequest", { requestId });
    }
  }
  return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
}

async function receive({ method, params }) {
  if (method === "Fetch.requestPaused") return intercept(params);
  const run = requests.get(params.requestId);
  if (!run) return;
  if (method === "Network.responseReceived") run.status = params.response.status;
  if (method === "Network.loadingFailed") {
    run.error = params.corsErrorStatus ? "CORS" : params.errorText;
    run.finished = Date.now();
  }
  if (method === "Network.loadingFinished") {
    try {
      const { body, base64Encoded } = await page.command("Network.getResponseBody", { requestId: params.requestId });
      run.data = JSON.parse(base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body);
    } catch {
      run.error = "Brak czytelnej odpowiedzi JSON";
    } finally {
      run.finished = Date.now();
    }
  }
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const root = document.querySelector("[data-rcn]")?.shadowRoot;
      const rcn = id => root?.getElementById(id);
      const offer = id => document.querySelector('[data-oferty] [data-part="' + id + '"]');
      return (${expression});
    })()`,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error("Błąd podczas sprawdzania interfejsu.");
  return result.value;
}

async function waitFor(check, label, timeout = 16000) {
  const until = Date.now() + timeout;
  do {
    const value = await check();
    if (value) return value;
    await delay(200);
  } while (Date.now() < until);
  throw new Error(label);
}

async function navigate(module) {
  await page.command("Page.navigate", { url: origin + "/#/" + module + "?ctx=" + encoded });
}

async function checkRcn(run) {
  await waitFor(() => evaluate("rcn('city')?.value === 'Olsztyn' && !!rcn('searchBtn')"), "RCN nie załadował miasta.");
  const dates = await evaluate(`(
    root.querySelector('[data-module="${run.mode.tab}"]').click(),
    rcn('area_mode').value = 'none',
    rcn('last12').checked = true,
    rcn('last12').dispatchEvent(new Event('change')),
    [rcn('date_from').value, rcn('date_to').value]
  )`);
  [run.from, run.to] = dates;
  assert.ok(dates.every(value => /^\d{4}-\d{2}-\d{2}$/.test(value)));
  await evaluate("rcn('searchBtn').click()");
  await waitFor(() => run.finished, "Brak odpowiedzi GET RCN w 125 s.", 125000);
  const { data, status, error } = run;
  assert.ok(!error && status === 200, "GET RCN: " + (error || status));
  assert.ok(Array.isArray(data.records), "API RCN bez listy transakcji.");
  const records = prepareRcnRecords(data.records, run.mode.tab)
    .filter(row => row.date && run.from <= row.date && row.date <= run.to);
  const prices = records.map(row => run.key === "built" || row.is_built_land ? row.building_price_m2 : row.price_m2)
    .filter(rate => Number.isFinite(rate) && rate > 0).sort((a, b) => a - b);
  const displayed = await waitFor(() => evaluate(String.raw`rcn('status').textContent.includes('W statystykach ceny/m²:') && ({
    counts: rcn('status').textContent.match(/W tabeli: ([0-9]+)\. W statystykach ceny\/m²: ([0-9]+)\. Bez stawki: ([0-9]+)/)?.slice(1).map(Number),
    rows: rcn('resultsTable').querySelectorAll('tbody .result-row').length,
    cards: Object.fromEntries([...rcn('stats').querySelectorAll('.card')].map(card =>
      [card.querySelector('.label').textContent, card.querySelector('.value').textContent])),
  })`), "RCN nie wyświetlił tabeli i statystyk.");
  assert.deepEqual(displayed.counts, [records.length, prices.length, records.length - prices.length]);
  assert.equal(displayed.rows, records.length);
  const mean = prices.length ? Math.round(prices.reduce((sum, rate) => sum + rate, 0) / prices.length) : null;
  const card = displayed.cards[run.mode.mean];
  assert.equal(card === "—" ? null : Number(card?.replace(/[^0-9]/g, "")), mean, "Średnia cena/m²");
  const diagnostics = data.diagnostics ?? {};
  const safeModes = ["r2_parquet", "local_parquet", "wfs"];
  return {
    from: run.from, to: run.to, source: safeModes.includes(diagnostics.source_mode) ? diagnostics.source_mode : "niepotwierdzone",
    apiRows: data.records.length, rows: records.length, rates: prices.length, mean,
    min: prices.length ? Math.round(prices[0]) : null,
    max: prices.length ? Math.round(prices.at(-1)) : null,
    fallback: diagnostics.used_teryt_gmina_fallback === true,
    limited: diagnostics.wynik_ograniczony_limitem === true,
    ...(run.key === "built" ? {
      withBuildings: records.filter(row => Number(row.building_count) > 0).length,
      withUsableRate: records.filter(row => row.price_m2 > 0 && row.building_area_basis === "usable").length,
      withEstimatedRate: records.filter(row => row.price_m2 > 0 && row.building_area_basis === "estimated_footprint_floors").length,
    } : {}),
  };
}

async function checkOffers(run) {
  await navigate("oferty");
  await waitFor(() => evaluate(`offer('location')?.value === ${JSON.stringify(city)} && !offer('submit').disabled`), "Oferty nie przejęły miasta.");
  await evaluate("offer('submit').click()");
  await waitFor(() => run.finished, "Brak odpowiedzi GET Oferty w 125 s.", 125000);
  const { data, status, error } = run;
  assert.ok(!error && status === 200, "GET Oferty: " + (error || status));
  assert.ok(Array.isArray(data.offers), "API bez listy ofert.");
  const normalized = normalizeResults(data, search, { name: city });
  const displayed = await waitFor(() => evaluate(`offer('results') && !offer('results').hidden && ({
    rows: offer('offers').querySelectorAll('tr').length,
    counters: ['filtered', 'duplicates', 'accepted'].map(key => offer(key).textContent),
    portalWarnings: !offer('sourceWarning').hidden,
    otodomWarning: offer('sourceWarning').textContent.includes('Otodom (odmowa dostępu, HTTP 403)'),
    otodomDirect: Boolean(offer('sourceWarning').querySelector('a')),
  })`), "Oferty nie wyświetliły wyników.");
  assert.equal(displayed.rows, normalized.offers.length);
  const formatter = new Intl.NumberFormat("pl-PL");
  assert.deepEqual(displayed.counters, [normalized.filtered, normalized.duplicates, normalized.accepted]
    .map(value => value == null ? "—" : formatter.format(value)));
  assert.equal(displayed.portalWarnings, normalized.sources.some(source => source.failed));
  let selected = false;
  if (displayed.rows) {
    selected = await evaluate(`(offer('offers').querySelector('input[type="checkbox"]').click(),
      offer('selected').querySelectorAll('tr').length === 1 && !offer('export').disabled)`);
    assert.ok(selected, "Oferty: wybór wiersza nie zasilił panelu porównania.");
  }
  const portalNames = ["otodom", "olx", "gratka", "morizon", "nieruchomosci-online", "adresowo", "domiporta"];
  const portalLabel = (name) => {
    const normalizedName = String(name ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return portalNames.find(portal => normalizedName.includes(portal)) || "inny portal";
  };
  const rawSources = Array.isArray(data.sources) ? data.sources : [];
  const otodom = rawSources.find(source => /^otodom$/i.test(source?.portal ?? source?.source ?? ""));
  const otodomPage = otodom?.pages?.[0];
  if (checkOtodom && Number(otodom?.httpStatus) === 403) {
    assert.ok(displayed.otodomWarning && displayed.otodomDirect, "Brak komunikatu HTTP 403 lub odnośnika Otodom.");
    const clip = await evaluate(`(() => {
      const warning = offer('sourceWarning');
      warning.scrollIntoView({ block: "center" });
      const { left, top, width, height } = warning.getBoundingClientRect();
      return { x: left + scrollX, y: top + scrollY, width, height, scale: 1 };
    })()`);
    const { data } = await page.command("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
    await writeFile(join(profile, "otodom-403.png"), Buffer.from(data, "base64"));
  }
  return {
    ...(checkHistory && { httpByPortal: rawSources.map(source => ({
      portal: portalLabel(source?.portal ?? source?.source),
      http: Number(source?.httpStatus) || 0,
    })) }),
    rows: displayed.rows, filtered: normalized.filtered, duplicates: normalized.duplicates, accepted: normalized.accepted,
    sources: normalized.sources.map(source => ({
      portal: portalLabel(source.name),
      failed: source.failed, filtered: source.filtered, accepted: source.accepted,
    })),
    selected,
    outsideArea: normalized.offers.filter(row => row.area != null && (row.area < 49.6 || row.area > 74.4)).length,
    rateDiscrepancies: normalized.offers.filter(row => row.price && row.area && row.priceM2
      && Math.abs(row.price / row.area - row.priceM2) > 1).length,
    ...(checkOtodom && { otodom: otodom ? {
      http: Number(otodom.httpStatus) || 0, fetched: otodom.fetched === true, directLink: displayed.otodomDirect,
      recognized: Number(otodom.recognized) || 0, pages: Number(otodom.pagesFetched) || 0,
      firstPage: otodomPage ? {
        http: Number(otodomPage.httpStatus) || 0,
        bytes: Number(otodomPage.htmlLength) || 0,
        redirected: /^location-redirect:/i.test(otodomPage.error ?? ""),
        timeout: /\b(?:timeout|ETIMEDOUT)\b/i.test(otodomPage.error ?? ""),
        networkError: /\b(?:ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN)\b/i.exec(otodomPage.error ?? "")?.[0] ?? null,
        ...(checkHistory && {
          augustOlsztynUrl: otodomPage.url === "https://www.otodom.pl/pl/wyniki/sprzedaz/mieszkanie/warminsko--mazurskie/olsztyn/olsztyn/olsztyn?areaMin=49&areaMax=75",
          responseIsAccessDenied: /access denied|request (?:could not be satisfied|blocked)|\bforbidden\b/i.test(otodomPage.debug?.sample ?? ""),
          hasListingsMarkup: Boolean(otodomPage.debug?.hasNextData || otodomPage.debug?.ofertaMentions),
        }),
      } : null,
    } : null }),
  };
}

async function step(key, check) {
  const run = { key, mode: modes[key] };
  active = run;
  let outcome;
  try {
    outcome = { pass: true, ...await check(run) };
  } catch (error) {
    outcome = { pass: false, message: error.message };
    process.exitCode = 1;
  } finally {
    active = null;
  }
  console.log(JSON.stringify({
    key, ...(checkHistory && { city }), ...outcome, sent: sent[key] ?? 0, http: run.status ?? null, networkError: run.error ?? null,
    elapsedMs: run.finished && run.started ? run.finished - run.started : null,
  }));
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(targets.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = event => void receive(event).catch(() => { externalErrors += 1; });
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Network.enable", { maxResourceBufferSize: 32000000, maxTotalBufferSize: 64000000 });
  await page.command("Network.setCacheDisabled", { cacheDisabled: true });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  if (only !== "rcn") await step("oferty", checkOffers);
  if (only !== "oferty" && !checkOtodom) {
    await navigate("rcn");
    for (const key of Object.keys(modes)) await step(key, checkRcn);
  }
  if (externalErrors) console.log(JSON.stringify({ interceptionErrors: externalErrors }));
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  await budget.close();
}
