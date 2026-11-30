import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, open, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { formatOfferNumber, normalizeResults } from "../app/js/modules/oferty/results.js";
import { prepareRcnRecords } from "../app/js/modules/rcn/records.js";
import { checkWordExportParts } from "./rcn-word-export-check.mjs";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, flag, edge, ...options] = process.argv.slice(2);
const [taskFlag, taskName] = options.slice(-2);
const customTask = taskFlag === "--task" ? taskName : null;
const [only, scope, extra] = customTask ? options.slice(0, -2) : options;
const testExports = only === "--exports";
const testFiveSources = only === "--five-offer-sources";
assert.ok(headed === "--headed" && flag === "--browser" && edge
  && !extra && (!customTask || (!testExports && !testFiveSources))
  && (!only || ["rcn", "oferty", "--exports", "--five-offer-sources"].includes(only))
  && (!scope || (testFiveSources && ["--pozostale-typy", "--komercyjne"].includes(scope))),
  'Użycie: node scripts/m10-owner-data.mjs --headed --browser "ścieżka do Edge" [[rcn|oferty] [--task nazwa] | --exports | --five-offer-sources [--pozostale-typy|--komercyjne]]');
const browserPath = chooseBrowserPath({ explicitPath: edge });
assert.ok(browserPath);
const city = "Olsztyn";
const teryt = "2862011";
const simc = "0964465";
const { encoded, reason } = encodeContext({
  version: "2", source: "start", kind: "miejscowosc", match: "exact",
  voivodeship: { code: "28", name: "warmińsko-mazurskie" },
  powiat: { code: "2862", name: city }, gmina: { terc7: teryt, name: city, kind: 1 },
  place: { name: city, simc7: simc, terc7: teryt },
});
assert.ok(encoded, reason);

const defaultTask = testFiveSources ? "m10-five-offer-sources" : testExports ? "m10-live-exports" : "m10-owner-data";
const task = customTask ?? defaultTask;
const profiles = resolve(".local-results", task);
await mkdir(profiles, { recursive: true });
const profile = await mkdtemp(join(profiles, "profile-"));
const downloads = join(profile, "downloads");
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
const offerCases = [
  ["oferty", search],
  ["oferty-dom", { ...search, propertyType: "dom", area: 150, tolerance: 30 }],
  ["oferty-dzialka", { ...search, propertyType: "działka", area: 1000, tolerance: 30 }],
  ["oferty-komercyjne", { ...search, propertyType: "Nieruchomość komercyjna", area: 100, tolerance: 50 }],
];
const rcnOrigin = new URL(BACKENDS.RCN.baseUrl).origin;
const offersOrigin = new URL(BACKENDS.Oferty.baseUrl).origin;
const exportPaths = { word: "/api/export_current.docx", combined: "/api/export_current.docx", xlsx: "/api/export_current.xlsx" };
const xlsx = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
let offerResult;
let exportCount;

function matches(url, run) {
  const query = url.searchParams;
  if (run.search) {
    return url.origin === offersOrigin && url.pathname === "/api/live/combined"
      && [...query].length === Object.keys(run.search).length
      && Object.entries(run.search).every(([key, value]) => query.get(key) === String(value));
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
  if (testExports && run && exportPaths[run.key] === url.pathname && url.origin === rcnOrigin && !url.search) {
    if (request.method === "OPTIONS" && !run.preflight) {
      const headers = Object.fromEntries(Object.entries(request.headers).map(([key, value]) => [key.toLowerCase(), value]));
      if (headers["access-control-request-method"] === "POST") {
        run.preflight = true;
        return page.command("Fetch.continueRequest", { requestId });
      }
    }
    if (request.method === "POST" && !sent[run.key] && networkId) {
      const encodedBody = request.postData ?? (await page.command("Network.getRequestPostData", { requestId: networkId })).postData;
      const body = JSON.parse(encodedBody);
      const word = run.key !== "xlsx";
      if (Array.isArray(body?.records) && body.records.length === exportCount && exportCount > 0 && exportCount <= 8
          && Object.keys(body).length === (word ? 2 : 1) && (!word || body.params?.city === city
            && body.params?.layer === "lokale" && body.params?.teryt === teryt.slice(0, 6)
            && body.params?.date_from === "2026-01-05" && body.params?.date_to === "2026-01-18")) {
        const reservation = join(profiles, run.key + ".sent");
        const lock = await open(reservation, "wx").catch((error) => {
          if (error.code !== "EEXIST") throw error;
        });
        if (lock) {
          await lock.close();
          sent[run.key] = 1;
          run.started = Date.now();
          run.export = true;
          requests.set(networkId, run);
          return page.command("Fetch.continueRequest", { requestId });
        }
        run.error = "Limit eksportu wykorzystany";
      } else {
        run.error = "Niezgodna liczba rekordów lub pola eksportu";
      }
    }
    return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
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
      if (run.export) {
        if (run.status === 200 && base64Encoded) run.bytes = Buffer.from(body, "base64");
      } else {
        run.data = JSON.parse(base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body);
      }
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
    ${testExports ? `rcn('date_from').value = '2026-01-05',
      rcn('date_to').value = '2026-01-18',
      rcn('date_to').dispatchEvent(new Event('change'))` : `rcn('last12').checked = true,
      rcn('last12').dispatchEvent(new Event('change'))`},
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
  if (testExports) {
    assert.equal(diagnostics.source_mode, "r2_parquet", "Brak potwierdzenia R2");
    assert.ok(records.length > 1, "Próba RCN wymaga więcej niż jednej transakcji.");
    exportCount = Math.min(8, records.length - 1);
    const excluded = await evaluate(`(() => {
      for (let index = ${exportCount}; index < ${records.length}; index += 1) {
        rcn('resultsTable').querySelectorAll('input.exclude-row')[index].click();
      }
      return rcn('resultsTable').querySelectorAll('input.exclude-row:checked').length;
    })()`);
    assert.equal(excluded, records.length - exportCount);
  }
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
  await waitFor(() => evaluate("offer('location')?.value === 'Olsztyn' && !offer('submit').disabled"), "Oferty nie przejęły miasta.");
  const query = run.search;
  await evaluate(`(() => {
    for (const [key, value] of Object.entries(${JSON.stringify({ propertyType: query.propertyType, area: query.area, tolerance: query.tolerance })})) {
      offer(key).value = value;
      offer(key).dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
  await evaluate("offer('submit').click()");
  await waitFor(() => run.finished, "Brak odpowiedzi GET Oferty w 125 s.", 125000);
  const { data, status, error } = run;
  assert.ok(!error && status === 200, "GET Oferty: " + (error || status));
  assert.ok(Array.isArray(data.offers), "API bez listy ofert.");
  const normalized = normalizeResults(data, query, { name: city });
  if (testExports) offerResult = normalized;
  const displayed = await waitFor(() => evaluate(`offer('results') && !offer('results').hidden && ({
    rows: offer('offers').querySelectorAll('tr').length,
    counters: ['filtered', 'duplicates', 'accepted'].map(key => offer(key).textContent),
    portalWarnings: !offer('sourceWarning').hidden,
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
  const expectedPortals = ["adresowo", "domiporta", "gratka", "morizon", "nieruchomosci-online"];
  const portalNames = [...expectedPortals, "otodom", "olx"];
  const portalKey = (name) => {
    const plain = String(name).toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
    return portalNames.find(portal => plain.includes(portal)) ?? "inne źródło";
  };
  function countRowsByPortal(rows) {
    const counts = {};
    for (const row of rows) {
      const portal = portalKey(row?.source || row?.portal || row?.url);
      counts[portal] = (counts[portal] ?? 0) + 1;
    }
    return counts;
  }
  const sources = normalized.sources.map((source, index) => ({
    portal: portalKey(source.name), failed: source.failed, filtered: source.filtered, accepted: source.accepted,
    ...(testFiveSources ? { http: Number(data.sources[index]?.httpStatus) || null } : {}),
  }));
  if (testFiveSources) {
    await evaluate(`offer('sourceDetails').open = true,
      (offer('sourceDetails').hidden ? offer('results') : offer('sourceDetails')).scrollIntoView({block:'start'})`);
    const names = await evaluate("[...offer('sources').children].map(row => row.textContent)");
    assert.deepEqual(names.map(portalKey), sources.map(source => source.portal));
    const { data: screenshot } = await page.command("Page.captureScreenshot", { format: "png" });
    await writeFile(join(profile, run.key + ".png"), Buffer.from(screenshot, "base64"));
  }
  const areaTolerance = query.area * query.tolerance / 100;
  return {
    rows: displayed.rows, filtered: normalized.filtered, duplicates: normalized.duplicates, accepted: normalized.accepted,
    sources,
    ...(testFiveSources ? {
      exactFive: JSON.stringify(sources.map(source => source.portal).sort()) === JSON.stringify(expectedPortals),
      allFiveReturnedOffers: expectedPortals.every(portal => sources.some(source => source.portal === portal && !source.failed && source.filtered > 0)),
      rowsByPortal: countRowsByPortal(normalized.offers),
      removedRowsByPortal: Array.isArray(data.duplicates) ? countRowsByPortal(data.duplicates.map(row => row?.duplicate)) : null,
      reportsSourceHealth: Array.isArray(data.sources),
    } : {}),
    selected,
    outsideArea: normalized.offers.filter(row => row.area != null && Math.abs(row.area - query.area) > areaTolerance + 1e-8).length,
    rateDiscrepancies: normalized.offers.filter(row => row.price && row.area && row.priceM2
      && Math.abs(row.price / row.area - row.priceM2) > 1).length,
  };
}

async function download(name) {
  return waitFor(async () => {
    const candidates = await readdir(downloads);
    const file = typeof name === "string" ? candidates.find(item => item === name) : candidates.find(item => name.test(item));
    if (!file) return null;
    return { file, bytes: await readFile(join(downloads, file)) };
  }, "Brak ukończonego pliku " + name, 12000);
}

async function checkOffersXlsx() {
  assert.ok(offerResult?.offers.length >= 3, "Oferty: próba wymaga co najmniej trzech wyników.");
  const expected = await evaluate(`(() => {
    const rows = offer('offers').querySelectorAll('tr');
    rows[1].querySelector('input').click();
    rows[2].querySelector('input').click();
    const links = [...offer('selected').querySelectorAll('a')].map(link => link.href);
    offer('export').click();
    return links;
  })()`);
  const { file, bytes } = await download(/^wybrane_oferty_Olsztyn_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const workbook = xlsx.read(bytes, { type: "buffer" });
  const sheet = workbook.Sheets["Wybrane oferty"];
  assert.ok(sheet);
  const [header, ...rows] = xlsx.utils.sheet_to_json(sheet, { header: 1 });
  assert.deepEqual(header, ["LP", "Typ", "Adres", "Źródło", "URL", "Cena", "Powierzchnia (m²)", "Cena/m²"]);
  assert.equal(rows.length, 3);
  assert.equal(expected.length, rows.length);
  const linksMatch = rows.every((row, index) => new URL(row[4]).href === expected[index]);
  assert.ok(linksMatch, "XLSX zawiera inne odnośniki niż wybrane oferty.");
  assert.ok(rows.every(row => row.slice(5).length === 3 && row.slice(5).every(Number.isFinite)
    && Math.abs(row[5] / row[6] - row[7]) <= 1));
  return { file, rows: rows.length };
}

function archive(bytes) {
  assert.ok(bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4])), "Niepoprawny plik OOXML.");
  const contents = xlsx.CFB.read(bytes, { type: "buffer" });
  assert.ok(xlsx.CFB.find(contents, "/[Content_Types].xml") && xlsx.CFB.find(contents, "/_rels/.rels"));
  return contents;
}

function wordText(xml) {
  return xml.replace(/<[^>]+>/g, "").replace(/[\u00a0\u202f]/g, " ");
}

async function checkRcnExport(run) {
  assert.ok(exportCount, "Brak wybranych transakcji RCN.");
  const word = run.key !== "xlsx";
  const combined = run.key === "combined";
  if (combined) {
    assert.ok(offerResult?.offers.length, "Brak rzeczywistych Ofert.");
    assert.ok(await evaluate("!rcn('includeOffers').disabled"), "Analiza Ofert jest niedostępna.");
    await evaluate("rcn('includeOffers').click()");
  }
  await evaluate(`rcn('${word ? "pdfBtn" : "exportBtn"}').click()`);
  await waitFor(() => run.finished || run.error, "Brak odpowiedzi eksportu RCN w 125 s.", 125000);
  assert.ok(!run.error && run.status === 200, "Eksport RCN: " + (run.error || run.status));
  const { file, bytes } = await download(word ? (combined ? "raport_rcn_z_ofertami.docx" : "raport_rcn.docx") : "rcn_wyniki.xlsx");
  const after = archive(bytes);
  if (!word) {
    const book = xlsx.read(bytes, { type: "buffer" });
    const rowsBySheet = book.SheetNames.map(name => xlsx.utils.sheet_to_json(book.Sheets[name], { header: 1 }));
    const rows = rowsBySheet.find(rows => rows.length === exportCount + 1);
    assert.ok(rows, "Brak arkusza z oczekiwaną liczbą transakcji.");
    assert.ok(rows.slice(1).every(row => row.filter(Number.isFinite).length >= 2));
    return { file, rows: rows.length - 1, sheets: book.SheetNames.length, serverBytesMatch: run.bytes?.equals(bytes) ?? null };
  }
  assert.ok(run.bytes, "Brak bazowego dokumentu Word z API do porównania.");
  const packageCheck = checkWordExportParts(archive(run.bytes), after, { combined });
  const xml = Buffer.from(xlsx.CFB.find(after, "/word/document.xml").content).toString("utf8");
  const text = wordText(xml);
  assert.ok(/Olsztyn/i.test(text), "Raport Word nie opisuje Olsztyna.");
  assert.ok(/kondygnacj/i.test(text) && !/\bPiętro\b|1–2 piętro|3–4 piętro|5 piętro i wyżej/u.test(text),
    "Niepoprawne określenie kondygnacji w raporcie.");
  const heading = "Analiza cen ofertowych";
  if (!combined) assert.ok(!text.includes(heading), "Raport standardowy zawiera sekcję ofertową.");
  if (combined) {
    const count = formatOfferNumber(offerResult.offers.length).replace(/[\u00a0\u202f]/g, " ");
    const failed = offerResult.sources.filter(source => source.failed).length;
    assert.ok((text.match(new RegExp(heading, "g")) ?? []).length === 1);
    for (const label of ["SIMC " + simc, "TERC " + teryt, "Liczba ofert po usunięciu duplikatów " + count,
      "Ceny ofertowe ogółem", "Ceny ofertowe za metr kwadratowy", "niedostępne " + failed,
      "Zakres RCN · transakcje 2026-01-05 – 2026-01-18"]) {
      assert.ok(text.includes(label), "Brak oczekiwanego podsumowania Ofert: " + label);
    }
  }
  return { file, selected: exportCount, offers: combined ? offerResult.offers.length : 0, ...packageCheck };
}

async function step(key, check, query) {
  const run = { key, mode: modes[key], search: query };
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
  const summary = {
    key, ...outcome, sent: sent[key] ?? 0, http: run.status ?? null, networkError: run.error ?? null,
    elapsedMs: run.finished && run.started ? run.finished - run.started : null,
  };
  if (testFiveSources) await writeFile(join(profile, key + ".json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(targets.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = event => void receive(event).catch(() => {
    externalErrors += 1;
    if (event.method === "Fetch.requestPaused") {
      void page.command("Fetch.failRequest", {
        requestId: event.params.requestId, errorReason: "BlockedByClient",
      }).catch(() => {});
    }
  });
  await page.command("Page.enable");
  await page.command("Runtime.enable");
  await page.command("Network.enable", { maxResourceBufferSize: 32000000, maxTotalBufferSize: 64000000 });
  await page.command("Network.setCacheDisabled", { cacheDisabled: true });
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  if (testExports) {
    await mkdir(downloads);
    await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  }
  if (testFiveSources) {
    const cases = scope === "--komercyjne" ? offerCases.slice(-1) : scope === "--pozostale-typy" ? offerCases.slice(1) : offerCases;
    for (const [key, query] of cases) await step(key, checkOffers, query);
  } else if (only !== "rcn") await step("oferty", checkOffers, search);
  if (testExports && offerResult) await step("oferty-xlsx", checkOffersXlsx);
  if (only !== "oferty" && !testFiveSources) {
    await navigate("rcn");
    for (const key of testExports ? ["locales"] : Object.keys(modes)) await step(key, checkRcn);
    if (testExports) {
      for (const key of Object.keys(exportPaths)) await step(key, checkRcnExport);
      console.log(JSON.stringify({ downloads }));
    }
  }
  if (externalErrors) {
    console.log(JSON.stringify({ interceptionErrors: externalErrors }));
    process.exitCode = 1;
  }
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
  await budget.close();
}
