import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [headed, browserFlag, browserArg] = process.argv.slice(2);
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserArg,
  'Użycie: node scripts/combined-report-smoke.mjs --headed --browser "ścieżka do Edge"');
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const artifacts = resolve(".local-results", "combined-report-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", "m9c-report.json"), "m9c-report");
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet M9c"); } finally { await budget.close(); }
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const errors = [];
const external = [];
let browser;
let page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(() => {
      const id = (name) => document.getElementById("start-" + name);
      const rcn = (name) => document.querySelector("[data-rcn]")?.shadowRoot?.getElementById(name);
      const part = (scope, name) => document.querySelector("[data-" + scope + "]")?.querySelector('[data-part="' + name + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const block = (scope) => document.querySelector('[data-report-section="' + scope + '"]');
      const change = (element, value, event = "change") => {
        element.value = value;
        element.dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${expression});
    })()`, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function check(expression) {
  for (let attempt = 0; attempt < 130; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(60);
  }
  await screenshot("blad");
  throw new Error(expression + " · " + await evaluate(
    "document.getElementById('module-view')?.innerText.slice(0,420) ?? ''",
  ));
}

async function pdf() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const bytes = await readFile(join(output, "raport_zbiorczy_2862011.pdf")).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (bytes?.length) {
      assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      return;
    }
    await delay(80);
  }
  throw new Error("Nie pobrano raportu PDF.");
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
        requestId: params.requestId, ...(!local && { errorReason: "BlockedByClient" }),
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
  await page.command("Page.navigate", { url: origin + "/?start=demo#/raport" });
  await check("document.querySelector('[data-combined-report] a')?.hash === '#/start' && !document.getElementById('combined-download')");
  await evaluate("go('start')");
  await check("id('submit') && !id('submit').disabled");
  await evaluate("change(id('mode'), 'parcel'), id('extra').click(), change(id('parcel-id'), '286201_1.0001.12/3', 'input'), change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465')");
  await check("!id('submit').disabled");
  await evaluate("id('form').requestSubmit()");
  await check("location.hash.includes('ctx=') && id('map-caption').textContent.includes('Obrys działki')");
  await evaluate("go('raport')");
  await check("document.querySelectorAll('[data-report-state=missing]').length === 5");
  await evaluate("go('dzialki')");
  await check("document.getElementById('dzialki-parcel-report')?.dataset.egibState === 'demo'");
  await evaluate("go('rcn')");
  await check("rcn('city')?.value === 'Olsztyn'");
  await evaluate("rcn('searchBtn').click()");
  await check("rcn('status').textContent.includes('W tabeli: 12')");
  await evaluate("go('oferty')");
  await check("part('oferty','submit') && !part('oferty','submit').disabled");
  await evaluate("part('oferty','form').requestSubmit()");
  await check("part('oferty','status').textContent.includes('Znaleziono')");
  await evaluate("go('podobne')");
  await check("part('podobne','example') && !part('podobne','example').disabled");
  await evaluate("part('podobne','example').click()");
  await check("!part('podobne','example').disabled && !document.querySelector('[data-podobne] .similar-distance').textContent.endsWith('—')");
  assert.ok(await evaluate("Array.from(document.querySelectorAll('[data-podobne] [data-field=number]')).some(input => input.value === '8/1')"));
  await evaluate("go('gminy')");
  await check("part('gminy','target')?.value === 'Olsztyn' && !part('gminy','filters').disabled");
  await evaluate("part('gminy','form').requestSubmit()");
  await check("part('gminy','ranking').children.length === 20");
  await evaluate("go('raport')");
  await check("document.querySelectorAll('[data-report-section]').length === 5 && !document.querySelector('[data-report-state=missing]')");
  assert.match(await evaluate("block('dzialki').textContent"), /Dane niepełne.*286201_1\.0001\.12\/3/);
  assert.match(await evaluate("block('rcn').textContent"), /Transakcje w analizie 12.*Ceny transakcyjne/);
  assert.match(await evaluate("block('oferty').textContent"), /Oferty po usunięciu duplikatów 5.*Ceny ofertowe/);
  assert.match(await evaluate("block('podobne').textContent"), /porównawcze 3/);
  assert.match(await evaluate("block('gminy').textContent"), /GUS Bank Danych Lokalnych.*Nowy Sącz/);
  await screenshot("raport-desktop");
  await evaluate("document.getElementById('combined-download').click()");
  await pdf();
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.command("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await evaluate("document.querySelector('.combined-title').scrollIntoView()");
  await screenshot("raport-mobile");
  const hash = await evaluate("location.hash");
  await evaluate("document.getElementById('clear-location').click()");
  await check("location.hash === '#/raport' && !document.getElementById('combined-download')");
  await evaluate("location.hash = " + JSON.stringify(hash));
  await check("document.querySelectorAll('[data-report-state=missing]').length === 5");
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log("PASS raport zbiorczy i PDF. " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
