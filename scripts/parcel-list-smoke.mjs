import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { planningSmokeFixture } from "./planning-smoke-fixtures.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [browserPath, output = ".local-results/parcel-list"] = process.argv.slice(2);
assert.ok(browserPath, 'Użycie: node scripts/parcel-list-smoke.mjs "<Edge>" [katalog-wyników]');
const parent = resolve(output);
await mkdir(parent, { recursive: true });
const out = await mkdtemp(join(parent, "edge-"));
const budget = await openSmokeBudget(join(parent, "budget.json"), "parcel-list");
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet przeglądarki"); }
finally { await budget.close(); }
const server = createStaticServer({ cspMode: "report-only" });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(out, "profile");
const child = spawn(chooseBrowserPath({ explicitPath: browserPath }),
  buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });

const a = "998877_2.0001.12/3", b = "998878_5.0002.AR_2.34/5";
const absent = "998877_2.0001.99", temporary = "998879_5.0003.21";
const wrong = "998877_2.0001.98";
const valid = new Map([[a, 16.7375], [b, 16.7415], [temporary, 16.7455]]);
const lookupUrls = [];
let retried = false;
let browser, page;

function parcelResponse(raw) {
  const url = new URL(raw);
  if (url.hostname !== "uldk.gugik.gov.pl" || url.searchParams.get("srid") !== "4326") return null;
  const id = url.searchParams.get("id");
  lookupUrls.push(raw);
  const x = valid.get(id);
  const row = (parcelId, west) => {
    const east = west + 0.0014, north = 53.1512, south = 53.1498;
    const wkt = "POLYGON((" + [[west,south],[east,south],[east,north],[west,north],[west,south]]
      .map(point => point.join(" ")).join(",") + "))";
    const [entity, district, ...number] = parcelId.split(".");
    return "0\n" + [parcelId, entity, number.join("."), "Powiat testowy", "Gmina " + entity, "Obręb " + district, wkt].join("|");
  };
  let body = "-1\n";
  const failed = id === temporary && !retried;
  if (id === wrong) body = row(a, valid.get(a));
  else if (x && !failed) body = row(id, x);
  return { responseCode: failed ? 503 : 200, responseHeaders: [
    { name: "Content-Type", value: "text/plain" }, { name: "Access-Control-Allow-Origin", value: "*" },
    { name: "Cache-Control", value: "no-store" },
  ], body: Buffer.from(body).toString("base64") };
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: '(()=>{const el=s=>document.getElementById("dzialki-"+s);return (' + expression + ');})()',
    returnByValue: true,
  });
  assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
  return result.value;
}
async function waitFor(expression) {
  const deadline = Date.now() + 12000;
  for (;;) {
    const value = await evaluate(expression);
    if (value) return value;
    if (Date.now() >= deadline) throw new Error("Nie spełniono: " + expression);
    await delay(80);
  }
}
async function screenshot(file) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(out, file), Buffer.from(data, "base64"));
}
function exactUrl(id) {
  return "https://uldk.gugik.gov.pl/?request=GetParcelById&id=" + encodeURIComponent(id)
    + "&result=id%2Cteryt%2Cparcel%2Ccounty%2Ccommune%2Cregion%2Cgeom_wkt&srid=4326";
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    const local = new URL(request.url).origin === origin;
    if (local) void page.command("Fetch.continueRequest", { requestId }).catch(() => {});
    else if (request.method === "GET") {
      const fixture = parcelResponse(request.url) ?? planningSmokeFixture(request.url);
      void page.command("Fetch.fulfillRequest", { requestId, ...fixture }).catch(() => {});
    } else void page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1360, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: out });
  await page.command("Page.navigate", { url: origin + "/#/dzialki" });
  await waitFor('el("parcel-list-submit") && !el("parcel-list-submit").disabled');
  const hash = await evaluate("location.hash");
  const input = [a, b, a, "12/3", absent, wrong, temporary].join("\n");
  await evaluate('(()=>{el("parcel-list").closest("details").querySelector("summary").click();'
    + 'el("parcel-list").value=' + JSON.stringify(input) + '; el("parcel-list-submit").click();})()');
  const summary = await waitFor('el("parcel-list-status").textContent.startsWith("Na liście PDF: 2") && el("parcel-list-status").textContent');
  for (const fragment of ["nowych: 2", "wejściu: 1", "identyfikatory: 1", "Brak wyniku: 2", "odczytu: 1"]) {
    assert.ok(summary.includes(fragment), summary);
  }
  const fitted = await evaluate('(()=>{const map=document.querySelector(".dzialki-map").getBoundingClientRect();'
    + 'return [...document.querySelectorAll("path.dzialki-selected-parcel")].map(path=>{const r=path.getBoundingClientRect();'
    + 'return r.width>0 && r.height>0 && r.left>=map.left && r.right<=map.right && r.top>=map.top && r.bottom<=map.bottom;});})()');
  assert.deepEqual(fitted, [true, true], "obie geometrie w bieżącym widoku");
  const idsInReport = () => evaluate('Array.from(el("pdf-parcels").querySelectorAll(":scope > li"),li=>li.firstChild.textContent)');
  assert.deepEqual(await idsInReport(), [a, b]);
  assert.equal(await evaluate("location.hash"), hash);
  assert.deepEqual(new Set(lookupUrls), new Set([a,b,absent,wrong,temporary].map(exactUrl)));
  assert.equal(lookupUrls.length, 5);
  await evaluate('document.querySelector(".dzialki-controls").scrollTop = el("parcel-list").closest("details").offsetTop - 48');
  await screenshot("01-import-i-mapa.png");
  retried = true;
  await evaluate('el("parcel-list-retry").click()');
  await waitFor('el("parcel-list-status").textContent.startsWith("Na liście PDF: 1")');
  assert.deepEqual(new Set(lookupUrls.slice(5)), new Set([absent,wrong,temporary].map(exactUrl)));
  assert.equal(lookupUrls.length, 8);
  assert.deepEqual(await idsInReport(), [a, b, temporary]);
  assert.equal(await evaluate('document.querySelectorAll("path.dzialki-selected-parcel").length'), 3);

  await evaluate('el("parcel-list").value=' + JSON.stringify(a) + ', el("parcel-list-submit").click()');
  await waitFor('el("parcel-list-status").textContent.startsWith("Na liście PDF: 1 (nowych: 0)")');
  assert.equal(lookupUrls.length, 8, "gotowa działka nie wymaga kolejnego zapytania");
  assert.deepEqual(await idsInReport(), [a, b, temporary]);
  await evaluate('location.hash="#/gminy"');
  await waitFor('!el("parcel-list")');
  await evaluate('location.hash="#/dzialki"');
  await waitFor('el("parcel-list-submit") && !el("parcel-list-submit").disabled');
  assert.deepEqual(await idsInReport(), [a, b, temporary]);
  assert.equal(await evaluate('document.querySelectorAll("path.dzialki-selected-parcel").length'), 3);
  await evaluate('el("pdf-save").scrollIntoView({block:"center"}), el("pdf-save").click()');
  await waitFor('el("pdf-status").textContent.includes("PDF gotowy")');
  let file;
  for (let attempt = 0; attempt < 70 && !file; attempt++) {
    file = (await readdir(out)).find(name => name.endsWith(".pdf"));
    if (!file) await delay(100);
  }
  assert.ok(file, "plik PDF zapisany");
  const content = await readFile(join(out, file));
  assert.equal(content.subarray(0, 5).toString(), "%PDF-");
  assert.match(content.subarray(-128).toString(), /%%EOF/);
  await screenshot("02-lista-pdf.png");
  await writeFile(join(out, "wynik.json"), JSON.stringify({
    summary, fitted, report: [a, b, temporary], lookupUrls, externalServiceRequests: 0, pdf: file, bytes: content.length,
  }, null, 2));
  console.log("PASS import, dopasowanie mapy, PDF, ponowienie i zachowanie stanu. " + out);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
