import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, browserFlag, browserArg, flag, customTask] = process.argv.slice(2);
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserArg && (!flag || flag === "--task" && customTask),
  'Użycie: node scripts/rcn-offers-report-smoke.mjs --headed --browser "ścieżka do Edge" [--task nazwa]');
const task = customTask ?? "m9-rcn-oferty";
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const artifacts = resolve(".local-results", "rcn-offers-report-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet M9"); } finally { await budget.close(); }
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const cfb = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js").CFB;
const errors = [];
const external = [];
let browser;
let page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(async () => {
      const id = (name) => document.getElementById("start-" + name);
      const rcn = (name) => document.querySelector("[data-rcn]")?.shadowRoot?.getElementById(name);
      const offers = (name) => document.querySelector("[data-oferty]")?.querySelector('[data-part="' + name + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const change = (element, value, event = "change") => {
        element.value = value;
        element.dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${expression});
    })()`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function check(expression) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(60);
  }
  await screenshot("blad");
  throw new Error(expression + " · " + await evaluate(
    "rcn('status')?.textContent ?? offers('status')?.textContent ?? id('status')?.textContent",
  ));
}

async function openRcn() {
  await evaluate("go('rcn')");
  await check("rcn('status')?.textContent.includes('Wybrano moduł: Lokale') && !rcn('searchBtn').disabled");
  await evaluate("rcn('searchBtn').click()");
  await check("rcn('status').textContent.includes('W tabeli: 12')");
}

async function lookupOffers(type) {
  await evaluate("go('oferty')");
  await check("offers('submit') && !offers('submit').disabled");
  await evaluate(`change(offers('propertyType'), ${JSON.stringify(type)}), offers('form').requestSubmit()`);
  await check("!offers('results').hidden && offers('status').textContent.includes('Znaleziono')");
}

async function readDownload(name) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const buffer = await readFile(join(output, name)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (buffer?.length) {
      const archive = cfb.read(buffer, { type: "buffer" });
      assert.ok(cfb.find(archive, "/[Content_Types].xml"));
      assert.ok(cfb.find(archive, "/_rels/.rels"));
      const xml = new TextDecoder().decode(cfb.find(archive, "/word/document.xml").content);
      return xml;
    }
    await delay(80);
  }
  throw new Error("Nie pobrano " + name);
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") {
      const url = new URL(params.request.url);
      const local = url.origin === origin;
      if (!local) external.push(url.hostname + url.pathname);
      void page.command(local ? "Fetch.continueRequest" : "Fetch.failRequest", {
        requestId: params.requestId,
        ...(!local && { errorReason: "BlockedByClient" }),
      }).catch((error) => errors.push(error.message));
    }
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: output });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/?start=demo#/start" });
  await check("id('submit') && !id('submit').disabled");
  await evaluate("change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465'), id('form').requestSubmit()");
  await check("location.hash.includes('ctx=')");

  await openRcn();
  await check("rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('Najpierw wyszukaj Oferty')");
  await evaluate("rcn('pdfBtn').click()");
  const standard = await readDownload("raport_rcn.docx");
  assert.match(standard, /Raport cen transakcyjnych RCN/);
  assert.match(standard, /Kondygnacja przykładowego lokalu · 1/);
  assert.doesNotMatch(standard, /Analiza cen ofertowych|Gemini/);
  await lookupOffers("dom");
  await openRcn();
  await check("rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('typu „mieszkanie”')");
  await lookupOffers("mieszkanie");
  await openRcn();
  await check("!rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('5 ofert')");
  await evaluate("rcn('includeOffers').click(), rcn('pdfBtn').click()");
  const combined = await readDownload("raport_rcn_z_ofertami.docx");
  for (const text of ["Raport cen transakcyjnych RCN", "Analiza cen ofertowych", "SIMC 0964465", "Liczba ofert po usunięciu duplikatów 5",
    "Ceny ofertowe ogółem", "Ceny ofertowe za metr kwadratowy", "promień 0 km", "osobnych prób"]) {
    assert.ok(combined.includes(text), text);
  }
  assert.ok(combined.indexOf("Raport cen transakcyjnych RCN") < combined.indexOf("Analiza cen ofertowych"));
  assert.ok(combined.includes("pageBreakBefore"));
  assert.doesNotMatch(combined, /example\.com/);
  assert.deepEqual(await evaluate(`await (async () => {
    const { prepareRcnWord } = await import("/js/modules/rcn/report-word.js");
    const cfb = window.XLSX.CFB;
    const encode = (value) => new TextEncoder().encode(value);
    const decode = (value) => new TextDecoder().decode(value);
    const archive = cfb.utils.cfb_new();
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    cfb.utils.cfb_add(archive, "word/document.xml", encode(
      '<w:document xmlns:w="' + ns + '"><w:body><w:p><w:r><w:t>RCN bazowy</w:t></w:r></w:p>'
      + '<w:p><w:r><w:t>Grupa „1–2 piętro”</w:t></w:r></w:p><w:sectPr/></w:body></w:document>',
    ));
    cfb.utils.cfb_add(archive, "word/styles.xml", encode('<w:styles xmlns:w="' + ns + '"/>'));
    const base = new Blob([cfb.write(archive, { type: "array", fileType: "zip", compression: true })]);
    const data = { place: { name: "Przykład & test", simc: "0123456", teryt: "0201011" },
      propertyType: "mieszkanie", at: "2026-10-01T10:00:00Z", areaFilter: "bez filtra powierzchni",
      count: 1, totalPrices: { count: 1, mean: 10000, median: 10000 },
      unitPrices: { count: 1, mean: 1000, median: 1000 } };
    const docx = await prepareRcnWord(base, data, {}, cfb, window);
    const unchanged = await prepareRcnWord(docx, null, {}, cfb, window);
    const files = cfb.read(new Uint8Array(await docx.arrayBuffer()), {type:"array"});
    const xml = new DOMParser().parseFromString(decode(cfb.find(files, "/word/document.xml").content), "application/xml");
    const body = xml.getElementsByTagNameNS(ns, "body")[0];
    return [body.firstElementChild.textContent, body.lastElementChild.localName, body.textContent.includes("Przykład & test"),
      body.textContent.includes("Grupa „Kondygnacje 1–2”"), unchanged === docx,
      decode(cfb.find(files, "/word/styles.xml").content) === '<w:styles xmlns:w="' + ns + '"/>'];
  })()`), ["RCN bazowy", "sectPr", true, true, true, true]);
  await evaluate("rcn('pdfBtn').scrollIntoView({block:'center'})");
  await screenshot("raport-rcn-z-ofertami");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await evaluate("rcn('includeOffers').scrollIntoView({block:'center'})");
  await screenshot("opcje-raportu-mobile");
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log("PASS raport RCN z Ofertami. " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
