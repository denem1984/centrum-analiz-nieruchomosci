import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { TOOLS_ENTRY_CODE } from "../app/js/modules/narzedzia/index.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { createStaticServer } from "./serve.mjs";

const [headed, flag, browserArg, sampleFlag, sampleFile] = process.argv.slice(2);
assert.ok(headed === "--headed" && flag === "--browser" && browserArg && (!sampleFlag || sampleFlag === "--samples" && sampleFile),
  'Użycie: node scripts/tools-browser-smoke.mjs --headed --browser "ścieżka do Edge" [--samples plik.json]');
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const samples = sampleFile ? JSON.parse(await readFile(sampleFile, "utf8")) : [];
const root = resolve(".local-results", "tools-browser-smoke");
await mkdir(root, { recursive: true });
const output = await mkdtemp(join(root, "run-"));
const task = "shared-tools-code";
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch()); } finally { await budget.close(); }
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
let browser, page;

async function evaluate(js) {
  const expression = `(() => {
    const el = id => document.getElementById("tools-" + id);
    const button = text => [...document.querySelectorAll(".tools-module button")].find(node => node.textContent.trim() === text);
    const text = () => document.querySelector(".tools-module")?.textContent ?? "";
    const enter = (code) => {
      el("pin").value = code;
      el("pin").form.requestSubmit();
    };
    const add = (name, kind) => {
      button("Dodaj narzędzie").click();
      el("name").value = name;
      el("kind").value = kind;
      el("kind").dispatchEvent(new Event("change"));
    };
    return (${js});
  })()`;
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function until(expression) {
  for (let attempt = 0; attempt < 110; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(65);
  }
  throw new Error("Brak oczekiwanego wyniku: " + expression);
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  const errors = [];
  const external = [];
  page.onEvent = ({ method, params }) => {
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    if (new URL(request.url).origin !== origin) {
      external.push(new URL(request.url).hostname);
      void page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(error => errors.push(error.message));
    } else void page.command("Fetch.continueRequest", { requestId }).catch(error => errors.push(error.message));
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1310, height: 940, deviceScaleFactor: 1, mobile: false });
  // Keep the fragment change separate from the first document navigation.
  await page.command("Page.navigate", { url: origin + "/?start=demo" });
  await until("document.querySelector('[data-module-link=\"narzedzia\"]')");
  await evaluate("document.querySelector('[data-module-link=\"narzedzia\"]').click()");
  await until("text().includes('Wpisz kod dostępu') && !el('pin-confirm')");
  await screenshot("wpisz-kod");
  await evaluate("enter('4821')");
  await until("text().includes('Nieprawidłowy kod')");
  await evaluate(`enter(${JSON.stringify(TOOLS_ENTRY_CODE)})`);
  await until("text().includes('Brak zapisanych narzędzi')");
  await evaluate(`(() => {
    add("Kalkulator próbny", "html");
    window.addEventListener("message", event => { if (event.data?.fixture) window.fixture = [event.origin, event.data.fixture]; });
    const data = new DataTransfer();
    data.items.add(new File(['<title>Test</title><script>let scope;try{parent.document.body;scope="dostęp"}catch{scope="izolacja"}parent.postMessage({fixture:scope},"*")<\/script>'],
      "przykład.html", { type: "text/html" }));
    el("file").files = data.files;
    el("add-form").requestSubmit();
  })()`);
  await until("text().includes('Zapisano „Kalkulator próbny”')");
  await evaluate("button('Kalkulator próbny').click()");
  await until("window.fixture?.join('/') === 'null/izolacja'");
  assert.equal(await evaluate("document.querySelector('.tools-viewer a').download"), "przykład.html");
  await evaluate("add('Adres przykład', 'url'), el('address').value = 'javascript:alert(0)', el('add-form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }))");
  await until("text().includes('Podaj adres HTTPS lub HTTP')");
  await evaluate("el('address').value = 'https://example.com/kalkulator', el('add-form').requestSubmit()");
  await until("text().includes('Zapisano „Adres przykład”')");
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.tools-list a'), link => [link.textContent, link.target, link.rel])"),
    [["Adres przykład", "_blank", "noopener noreferrer"]]);
  await evaluate("button('Zablokuj').click()");
  await until("text().includes('Wpisz kod dostępu') && !text().includes('Kalkulator próbny')");
  await evaluate("enter('1111')");
  await until("text().includes('Nieprawidłowy kod')");
  await evaluate(`enter(${JSON.stringify(TOOLS_ENTRY_CODE)})`);
  await until("text().includes('Kalkulator próbny')");
  await evaluate("localStorage.setItem('centrum-narzedzia-kod', 'stary lokalny zapis testowy')");
  await page.command("Page.reload");
  await until("text().includes('Wpisz kod dostępu') && !text().includes('Kalkulator próbny')");
  await evaluate(`enter(${JSON.stringify(TOOLS_ENTRY_CODE)})`);
  await until("text().includes('Kalkulator próbny') && text().includes('Adres przykład')");
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);

  if (samples.length) await page.command("DOM.enable");
  for (const { name, path, marker } of samples) {
    await evaluate(`add(${JSON.stringify(name)}, "html")`);
    const { root: dom } = await page.command("DOM.getDocument");
    const { nodeId } = await page.command("DOM.querySelector", { nodeId: dom.nodeId, selector: "#tools-file" });
    await page.command("DOM.setFileInputFiles", { files: [resolve(path)], nodeId });
    await evaluate(`el('name').value = ${JSON.stringify(name)}, el('add-form').requestSubmit()`);
    await until(`text().includes(${JSON.stringify("Zapisano „" + name + "”")})`);
    await evaluate(`button(${JSON.stringify(name)}).click()`);
    await until(`document.querySelector('.tools-viewer iframe')?.srcdoc.includes(${JSON.stringify(marker)})`);
  }
  await screenshot("biblioteka");
  console.log("PASS Narzędzia, blokada, zapis, otwieranie, izolacja oraz " + samples.length + " plików. " + output);
} catch (error) {
  await screenshot("blad").catch(() => {});
  console.log(output);
  throw error;
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
