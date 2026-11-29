import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, waitForDebugger } from "./browser-smoke.mjs";
import { createAiPreview } from "./serve-ai.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [edge, flag, customTask] = process.argv.slice(2);
assert.ok(edge && (!flag || flag === "--task" && customTask), 'Użycie: node scripts/ai-browser-smoke.mjs "ścieżka do Edge" [--task identyfikator]');
const task = customTask ?? "m-ai-reports";
const artifacts = resolve(".local-results", "ai-browser-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet testów przeglądarkowych"); } finally { await budget.close(); }
const server = createAiPreview();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(output, "profile");
const child = spawn(edge, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const cfb = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js").CFB;
const errors = [];
const external = [];
const reports = [];
let browser;
let page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(async () => {
      const id = (name) => document.getElementById("start-" + name);
      const rcnRoot = document.querySelector("[data-rcn]")?.shadowRoot;
      const rcn = (name) => rcnRoot?.getElementById(name);
      const part = (module, name) => document.querySelector("[data-" + module + "]")?.querySelector('[data-part="' + name + '"]');
      const panel = (module) => (module === "rcn" ? rcnRoot : document)?.querySelector('[data-ai-report="' + module + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const change = (element, value, event = "change") => {
        element.value = value;
        element.dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${expression});
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function check(expression) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(60);
  }
  await screenshot("blad");
  throw new Error(expression + " · " + await evaluate(
    "rcn('status')?.textContent ?? Array.from(document.querySelectorAll('[data-ai-report], #start-ai-view-status')).map(node => node.textContent).join(' / ')",
  ));
}

async function draft(module) {
  const selector = "panel(" + JSON.stringify(module) + ")";
  await check(selector + " && !" + selector + ".querySelector('button').disabled");
  await evaluate(selector + ".open = true, " + selector + ".querySelector('button').click()");
  await check(selector + ".querySelector('textarea').value.includes('Bieżące informacje')");
  await check(selector + ".querySelector('[role=status]').textContent.includes('przykładowy')");
}

async function downloaded(name) {
  for (let attempt = 0; attempt < 70; attempt += 1) {
    const buffer = await readFile(join(output, name)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (buffer?.length) return buffer;
    await delay(80);
  }
  throw new Error("Nie pobrano " + name);
}

async function word(name) {
  const file = cfb.read(await downloaded(name), { type: "buffer" });
  assert.ok(cfb.find(file, "/[Content_Types].xml"));
  return new TextDecoder().decode(cfb.find(file, "/word/document.xml").content);
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method !== "Fetch.requestPaused") return;
    const url = new URL(params.request.url);
    const local = url.origin === origin;
    if (!local) external.push(url.hostname + url.pathname);
    if (local && url.pathname === "/api/ai-report") {
      const { module, map, mapNote } = JSON.parse(params.request.postData);
      reports.push({ module, map: Boolean(map), baseTiles: map?.baseTiles, mapNote });
    }
    void page.command(local ? "Fetch.continueRequest" : "Fetch.failRequest", {
      requestId: params.requestId, ...(!local && { errorReason: "BlockedByClient" }),
    }).catch((error) => errors.push(error.message));
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: output });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/?start=demo#/start" });
  await check("id('submit') && !id('submit').disabled");
  await evaluate("change(id('mode'), 'parcel'), id('extra').click(), change(id('parcel-id'), '286201_1.0001.12/3', 'input'), change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465'), id('form').requestSubmit()");
  await check("location.hash.includes('ctx=') && !id('ai-view').disabled");
  await evaluate("id('ai-view').click()");
  await check("id('ai-view-status').textContent.includes('gotowy do analizy')");
  await evaluate("go('gminy')");
  await check("part('gminy','target')?.value === 'Olsztyn' && !part('gminy','filters').disabled");
  await evaluate("part('gminy','form').requestSubmit()");
  await draft("gminy");
  await evaluate("panel('gminy').querySelector('input').click(), panel('gminy').querySelectorAll('button')[1].click()");
  assert.match((await downloaded("raport-gemini-gminy.pdf")).toString("ascii", 0, 8), /^%PDF-/);
  await evaluate("go('dzialki')");
  await draft("dzialki");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await check("document.documentElement.scrollWidth <= innerWidth + 1");
  await evaluate("panel('dzialki').scrollIntoView({block:'center'})");
  await screenshot("dzialki-mobile");
  await evaluate("panel('dzialki').querySelector('input').click(), panel('dzialki').querySelectorAll('button')[1].click()");
  assert.match((await downloaded("raport-gemini-dzialki.pdf")).toString("ascii", 0, 8), /^%PDF-/);
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  await evaluate("go('oferty')");
  await check("part('oferty','submit') && !part('oferty','submit').disabled");
  await evaluate("part('oferty','form').requestSubmit()");
  await check("part('oferty','status').textContent.includes('Znaleziono')");
  await evaluate("go('rcn')");
  await check("rcn('status')?.textContent.includes('Wybrano moduł: Lokale') && !rcn('searchBtn').disabled");
  await evaluate("rcn('searchBtn').click()");
  await check("rcn('status').textContent.includes('W tabeli: 12')");
  await draft("rcn");
  await evaluate("rcn('pdfBtn').click()");
  const standard = await word("raport_rcn.docx");
  assert.doesNotMatch(standard, /Analiza cen ofertowych|analityczne Gemini/);
  await check("!rcn('includeOffers').disabled");
  await evaluate("rcn('includeOffers').click(), rcn('pdfBtn').click()");
  const offers = await word("raport_rcn_z_ofertami.docx");
  assert.match(offers, /Analiza cen ofertowych/);
  assert.doesNotMatch(offers, /analityczne Gemini/);
  await check("!rcn('pdfBtn').disabled");
  await evaluate("panel('rcn').querySelector('input').click(), rcn('pdfBtn').click()");
  const combined = await word("raport_rcn_z_ofertami_z_gemini.docx");
  assert.match(combined, /Raport cen transakcyjnych RCN.*Analiza cen ofertowych.*Uzupełnienie analityczne Gemini/s);
  assert.ok(combined.startsWith(offers.slice(0, offers.lastIndexOf("</w:body>"))), "Zachowano istniejącą treść Worda");
  const appendix = combined.slice(combined.indexOf("Uzupełnienie analityczne Gemini"));
  assert.match(appendix, /Tekst przykładowy/);
  assert.doesNotMatch(appendix, /https?:|Źródła|\[1\]/);
  await screenshot("rcn-gemini");
  await evaluate("rcn('map').querySelector('.leaflet-control-zoom-in').click()");
  await check("panel('rcn').querySelector('input').disabled && panel('rcn').querySelector('[role=status]').textContent.includes('Zmieniono zakres')");
  assert.deepEqual(reports.map(({ module, map }) => [module, map]), [["gminy", true], ["dzialki", true], ["rcn", true]]);
  assert.ok(reports.every(({ baseTiles }) => Number.isSafeInteger(baseTiles) && baseTiles >= 0));
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log("PASS Start/Gminy, Działki, RCN (3 warianty Word) i unieważnienie kadru. " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
