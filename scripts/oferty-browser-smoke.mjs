import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { createOffersDemoFetch } from "../app/js/modules/oferty/demo.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget, validateSmokeTask } from "./smoke-budget.mjs";

const args = process.argv.slice(2);
if (![3, 5].includes(args.length) || args[0] !== "--headed" || args[1] !== "--browser"
  || (args.length === 5 && args[3] !== "--task")) {
  throw new Error('Użycie: node scripts/oferty-browser-smoke.mjs --headed --browser "ścieżka do Edge" [--task id-zadania]');
}
const browserPath = chooseBrowserPath({ explicitPath: args[2] });
assert.ok(browserPath, "Brak wskazanej przeglądarki");
const artifacts = resolve(".local-results", "oferty-browser-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const task = validateSmokeTask(args[4] ?? "oferty-m6");
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try {
  assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet testu Ofert");
} finally {
  await budget.close();
}

const profile = join(output, "profile");
const downloads = join(output, "downloads");
await mkdir(downloads);
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const fixtureFetch = createOffersDemoFetch();
const { encoded: standaloneContext } = encodeContext({
  version: "1", source: "start", kind: "punkt", match: "exact",
  point: { lat: 53.78, lon: 20.48, crs: "EPSG:4326" },
});
assert.ok(standaloneContext);
const standaloneUrl = origin + "/#/oferty?ctx=" + standaloneContext;
const unitRows = [["28", "WARMIŃSKO-MAZURSKIE", "województwo"], ["2862", "Olsztyn", "miasto na prawach powiatu"], ["2862011", "Olsztyn", "gmina miejska"],
  ["02", "PRZYKŁADOWE", "województwo"], ["0201", "północny", "powiat"], ["0202", "południowy", "powiat"],
  ["0201011", "Testowo", "gmina miejska"], ["0202011", "Testowo", "gmina miejska"]];
const placeRows = [["0964465", "Olsztyn", "2862011", "miasto", "0964465"],
  ["0101001", "Testowo", "0201011", "miasto", "0101001"], ["0102001", "Testowo", "0202011", "miasto", "0102001"]];
const requested = [];
const unexpected = [];
const exceptions = [];
let page;
let browser;

async function action(expression) {
  const result = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const root = document.querySelector('[data-oferty]');
      const el = (id) => root?.querySelector('[data-part="' + id + '"]');
      const set = (id, value) => { el(id).value = value; el(id).dispatchEvent(new Event('change', { bubbles: true })); };
      const type = (id, value) => { el(id).value = value; el(id).dispatchEvent(new Event('input', { bubbles: true })); };
      return (${expression});
    })()`, returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.result?.description ?? result.exceptionDetails.text);
  return result.result?.value;
}

async function check(expression) {
  for (let index = 0; index < 100; index += 1) {
    if (await action(expression)) return;
    await delay(75);
  }
  throw new Error("Brak oczekiwanego stanu " + expression + " • " + await action("el('status')?.textContent"));
}

async function capture(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name), Buffer.from(data, "base64"));
}

async function handle({ requestId, request }) {
  const url = new URL(request.url);
  const catalog = url.origin === origin && /^\/data\/location\/(units|places-(\d\d))\.json$/.exec(url.pathname);
  if (catalog) {
    const rows = catalog[1] === "units" ? unitRows : placeRows.filter(([, , terc]) => terc.startsWith(catalog[2]));
    return page.command("Fetch.fulfillRequest", { requestId, responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(rows)).toString("base64") });
  }
  if (url.origin === origin) return page.command("Fetch.continueRequest", { requestId });
  const backend = Object.values(BACKENDS).find(({ baseUrl }) => baseUrl === url.origin);
  if (request.method !== "GET" || !backend) {
    unexpected.push(request.method + " " + url.href);
    return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  let result;
  if (url.pathname === backend.healthPath) result = Response.json({ ok: true });
  else if (backend.id === "Oferty" && url.pathname === "/api/live/combined") {
    requested.push(url.pathname + url.search);
    if (url.searchParams.get("area") === "999") result = Response.json({ error: "Przykładowa awaria Ofert." }, { status: 502 });
    else {
      if (url.searchParams.get("area") === "1234") await delay(550);
      result = await fixtureFetch(url);
      if (url.searchParams.get("propertyType") === "Nieruchomość komercyjna") {
        const data = await result.json();
        const sources = data.sources.filter(({ portal }) => portal !== "Morizon");
        if (url.searchParams.get("radius") === "0") {
          const sample = { ...data.offers[0], source: "Adresowo", street: "" };
          const added = [
            { ...sample, url: "https://adresowo.pl/o/lokal-testowo-ul-probna-xx0001" },
            { ...sample, url: "https://adresowo.pl/o/lokal-lodz-ul-probna-xx0002" },
            { ...sample, locality: "Warszawa", url: "https://adresowo.pl/o/lokal-warszawa-ul-probna-xx0003" },
            { ...sample, url: "https://adresowo.pl/o/xx0004" },
          ];
          const source = sources.find(({ portal }) => portal === "Adresowo");
          source.filtered += added.length;
          source.fetched = true;
          source.httpStatus = 200;
          data.offers.push(...added);
          data.beforeCrossDedup += added.length;
          data.unique += added.length;
        }
        if (url.searchParams.get("radius") === "30") {
          const offers = url.searchParams.get("area") === "158" ? [] : [
            { ...data.offers[0], url: "https://adresowo.pl/o/abc001", source: "Adresowo",
              locality: "Testowo", locationVerified: true, distanceKm: 0 },
            { ...data.offers[1], url: "https://adresowo.pl/o/abc002", source: "Adresowo",
              locality: "Bliskowo", locationVerified: true, distanceKm: 18.5 },
            { ...data.offers[2], url: "https://adresowo.pl/o/abc003", source: "Adresowo",
              locality: "Dalekowo", locationVerified: true, distanceKm: 42 },
          ];
          const radiusSource = { portal: "Adresowo", fetched: true, httpStatus: 200, filtered: offers.length,
            appliedRadius: offers.length ? 30 : 0, radiusSupported: Boolean(offers.length),
            unknownLocation: 1, ...(offers.length && { radiusCoverage: "partial", locationMethod: "listing-location" }) };
          result = Response.json({ ...data, offers, sources: [radiusSource],
            beforeCrossDedup: offers.length, unique: offers.length, duplicatesRemoved: 0 });
        } else {
          result = Response.json({ ...data, sources });
        }
      }
    }
  } else {
    unexpected.push(request.method + " " + url.href);
    return page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  }
  try {
    return await page.command("Fetch.fulfillRequest", {
      requestId, responseCode: result.status,
      responseHeaders: [
        { name: "Content-Type", value: "application/json" },
        { name: "Access-Control-Allow-Origin", value: "*" },
      ],
      body: Buffer.from(await result.arrayBuffer()).toString("base64"),
    });
  } catch (error) {
    if (url.searchParams.get("area") !== "1234" || !/Invalid InterceptionId/i.test(error.message)) throw error;
  }
}

async function downloadedXlsx() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const file = (await readdir(downloads)).find((name) => name.endsWith(".xlsx"));
    if (file) return join(downloads, file);
    await delay(75);
  }
  throw new Error("Edge nie zakończył pobierania XLSX");
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") void handle(params).catch((error) => exceptions.push(error.message));
    if (method === "Runtime.exceptionThrown") exceptions.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.command("Runtime.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });

  await page.command("Page.navigate", { url: origin + "/?oferty=demo#/oferty" });
  await check("el('demo')?.hidden === false");
  await check("el('previewLink').getAttribute('href') === './#/oferty'");
  await action("el('location').focus(), type('location', 'olsz')");
  await check("el('suggestions').children.length === 1");
  assert.ok(await action("document.activeElement === el('location')"));
  assert.ok(await action("el('radius').focus(), document.activeElement === el('radius')"));
  await check("el('suggestions').hidden");
  await action("el('location').focus()");
  await check("!el('suggestions').hidden && el('suggestions').children.length === 1");
  await action(`el('location').dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true })),
    el('location').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }))`);
  await check("el('location').value === 'Olsztyn' && el('suggestions').hidden");
  await action("el('form').requestSubmit()");
  await check("el('offers').children.length === 5 && !el('results').hidden");
  assert.deepEqual(await action("['filtered', 'duplicates', 'accepted'].map((key) => el(key).textContent)"), ["8", "3", "5"]);
  await check("el('countWarning').hidden && [...el('sources').children].some(card => card.textContent.includes('Duplikaty 3 · Przyjęte 1'))");
  await check("el('sourceWarning').textContent.includes('Adresowo') && el('sources').children.length === 4");
  await action("root.querySelector('[data-offerty-sort=price]').click(), root.querySelector('[data-offerty-sort=price]').click()");
  assert.equal(await action("root.querySelector('[data-offerty-sort=price]').closest('th').getAttribute('aria-sort')"), "descending");
  await action("el('offers').querySelector('input[type=checkbox]').click()");
  await check("el('selected').children.length === 1 && !el('export').disabled");
  await action("type('myPrice', '902000'), type('myArea', '100')");
  await check("el('mean').textContent.includes('8') && el('difference').textContent.includes('+')");
  await action("el('export').click()");
  await check("el('exportStatus').textContent.includes('Wyeksportowano 1')");
  const require = createRequire(import.meta.url);
  const xlsx = require("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js");
  const workbook = xlsx.read(await readFile(await downloadedXlsx()), { type: "buffer" });
  const sheet = workbook.Sheets["Wybrane oferty"];
  assert.match(sheet.C2.v, /Olsztyn.*Przykładowa/);
  assert.equal(typeof sheet.F2.v, "number");
  assert.equal(sheet.A3, undefined);
  await action("el('selected').scrollIntoView({ block: 'center' })");
  await capture("oferty-porownanie.png");
  await action("el('selected').querySelector('input[type=checkbox]').click()");
  await check("el('export').disabled && el('selectedWrap').hidden");
  assert.deepEqual(requested, []);

  await page.command("Page.navigate", { url: standaloneUrl });
  await check("el('demo')?.hidden === true");
  await check("el('previewLink').getAttribute('href') === './?oferty=demo#/oferty'");
  await action("el('location').focus(), type('location', 'Testowo'), el('form').requestSubmit()");
  await check("el('status').textContent.includes('Kilka miejscowości')");
  await check("!el('suggestions').hidden && el('suggestions').children.length === 2");
  await action("[...el('suggestions').children].find((item) => item.textContent.includes('południowy')).click(), set('propertyType', 'działka'), set('radius', '10'), set('mode', 'range'), set('min', '800'), set('max', '1200')");
  await action("el('form').requestSubmit()");
  await check("el('offers').children.length === 5 && !el('results').hidden");
  assert.deepEqual(requested, [
    "/api/live/combined?location=Testowo&teryt=0202011&simc=0102001&area=1000&tolerance=20&radius=10&propertyType=dzia%C5%82ka&powiat=po%C5%82udniowy&gmina=Testowo",
  ]);
  await check("el('sources').textContent.includes('Źródło ograniczyło wyniki do miejscowości')");
  await check("!el('scopeWarning').hidden && el('scopeWarning').textContent.includes('Nazwa się powtarza')");
  await action("el('sourceDetails').open = true, el('results').scrollIntoView()");
  await capture("oferty-wyniki-zrodel.png");
  await action("set('mode', 'none'), set('propertyType', 'Nieruchomość komercyjna'), el('form').requestSubmit()");
  await check("el('query').textContent.includes('komercyjna') && el('query').textContent.includes('bez filtra')");
  assert.match(requested.at(-1), /area=1000000&tolerance=100&radius=10&propertyType=Nieruchomo%C5%9B%C4%87%20komercyjna&/);
  await check("el('accepted').textContent === '5' && !el('countWarning').hidden && el('countWarning').textContent.includes('statusu portalu: 1')");
  await capture("oferty-brak-statusu-portalu.png");
  await action("set('radius', '0'), el('form').requestSubmit()");
  await check("el('accepted').textContent === '6' && !el('locationWarning').hidden");
  assert.match(requested.at(-1), /radius=0&propertyType=Nieruchomo%C5%9B%C4%87%20komercyjna&/);
  assert.match(await action("el('locationWarning').textContent"), /spoza lokalizacji: 1.*W 2 ogłoszeniach portal podał za mało danych/);
  assert.ok(await action("el('offers').querySelector('[href*=lokal-testowo]') && !el('offers').querySelector('[href*=lokal-lodz], [href*=lokal-warszawa], [href*=xx0004]')"));
  await action("el('sourceDetails').open = true, el('results').scrollIntoView()");
  await capture("oferty-promien-zero.png");
  await action("set('radius', '30'), set('mode', 'percent'), set('area', '157'), el('form').requestSubmit()");
  await check("el('accepted').textContent === '2' && el('scopeWarning').textContent.includes('część szukanego obszaru')");
  await check("el('offers').textContent.includes('Bliskowo') && !el('offers').textContent.includes('Dalekowo')");
  await action("el('results').scrollIntoView()");
  await capture("oferty-promien-czesciowy.png");
  await action("set('area', '158'), el('form').requestSubmit()");
  await check("el('accepted').textContent === '0' && el('scopeWarning').textContent.includes('nie przeszukały promienia 30 km')");
  await check("el('empty').textContent.includes('W przeszukanej części obszaru')");
  await capture("oferty-brak-przeszukania-promienia.png");
  await action("set('mode', 'percent'), set('propertyType', 'dom'), set('area', '999'), el('form').requestSubmit()");
  await check("el('status').textContent.includes('Przykładowa awaria Ofert') && el('results').hidden");
  await action("set('area', '1234'), el('form').requestSubmit()");
  for (let index = 0; index < 100 && !requested.at(-1).includes("area=1234"); index += 1) await delay(10);
  assert.ok(requested.at(-1).includes("area=1234"));
  await action("el('cancel').click()");
  await check("el('status').textContent.includes('anulowane') && !el('submit').disabled");
  await action("set('area', '120'), el('form').requestSubmit()");
  await check("el('query').textContent.includes('dom') && !el('results').hidden");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 820, deviceScaleFactor: 1, mobile: true });
  await action("root.scrollIntoView()");
  await capture("oferty-mobile.png");
  assert.ok(await action("document.documentElement.scrollWidth <= window.innerWidth"));
  await action("document.querySelector('[data-module-link=narzedzia]').click()");
  await check("!root");
  await action("document.querySelector('[data-module-link=oferty]').click()");
  await check("el('location')?.value === 'Testowo' && !el('results').hidden");
  await page.command("Page.reload");
  await check("el('location')?.value === ''");
  await action("el('location').focus(), type('location', 'Olsztyn'), el('form').requestSubmit()");
  await check("!el('results').hidden && el('locationStatus').textContent.includes('Wybrano Olsztyn')");
  assert.equal(requested.at(-1),
    "/api/live/combined?location=Olsztyn&teryt=2862011&simc=0964465&area=62&tolerance=20&radius=0&propertyType=mieszkanie&powiat=Olsztyn&gmina=Olsztyn");
  await delay(600);
  assert.deepEqual(exceptions, []);
  assert.deepEqual(unexpected, []);
  await writeFile(join(output, "result.json"), JSON.stringify({ requested, sentToExternalServices: 0 }, null, 2));
  console.log("PASS Oferty, cztery typy, trzy tryby filtrów, kody lokalizacji, dane częściowe, sortowanie, kalkulator, XLSX, anulowanie i mobile. " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
