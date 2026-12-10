import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { TOOLS_ENTRY_CODE } from "../app/js/modules/narzedzia/index.js";
import { PUBLISHED_TOOLS } from "../app/js/modules/narzedzia/published.js";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { createStaticServer } from "./serve.mjs";
import { readCspMode } from "./hosting-policy.mjs";

const cspMode = readCspMode(process.argv.slice(2));
const args = process.argv.slice(2).filter(value => !["--csp-report-only", "--csp-enforce"].includes(value));
const [headed, flag, browserArg, ...options] = args;
const flags = new Map();
for (let index = 0; index < options.length; index += 2) {
  const name = options[index];
  assert.ok(["--samples", "--task"].includes(name) && options[index + 1] && !flags.has(name));
  flags.set(name, options[index + 1]);
}
assert.ok(headed === "--headed" && flag === "--browser" && browserArg,
  'Użycie: node scripts/tools-browser-smoke.mjs --headed --browser "ścieżka do Edge" [--samples plik.json] [--task nazwa] [--csp-report-only|--csp-enforce]');
const sampleFile = flags.get("--samples");
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const samples = sampleFile ? JSON.parse(await readFile(sampleFile, "utf8")) : [];
await Promise.all(samples.map(sample => access(sample.path)));
const root = resolve(".local-results", "tools-browser-smoke");
await mkdir(root, { recursive: true });
const output = await mkdtemp(join(root, "run-"));
const task = flags.get("--task") ?? "shared-tools-catalog";
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch()); } finally { await budget.close(); }
const server = createStaticServer({ cspMode });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(output, "profile");
// Apply the network limit to popup windows and their frames as well as the main target.
const browserArgs = [...buildBrowserLaunchArgs({ headed: true, profile }), "--proxy-server=http://127.0.0.1:9"];
const child = spawn(browserPath, browserArgs, { stdio: "ignore" });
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
    const add = (name) => {
      button("Dodaj narzędzie").click();
      el("name").value = name;
    };
    return (${js});
  })()`;
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function seedExistingHtml(name, filename, content) {
  const encoded = content.toString("base64");
  await evaluate(`(async () => {
    const { createToolsStore } = await import("/js/modules/narzedzia/store.js");
    const store = createToolsStore(indexedDB);
    const bytes = Uint8Array.from(atob(${JSON.stringify(encoded)}), char => char.charCodeAt(0));
    const file = new File([bytes], ${JSON.stringify(filename)}, {type:"text/html"});
    await store.save({id:crypto.randomUUID(), kind:"html", name:${JSON.stringify(name)}, file});
    store.close();
  })()`);
}

async function screenshot(name, target = page) {
  const { data } = await target.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function until(expression) {
  for (let attempt = 0; attempt < 110; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(65);
  }
  throw new Error("Brak oczekiwanego wyniku: " + expression);
}

async function findPopup(port, main, matches) {
  for (let attempt = 0; attempt < 110; attempt += 1) {
    const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
    const popup = tabs.find(tab => tab.type === "page" && tab.id !== main.id && matches(tab));
    if (popup) {
      const { windowId } = await browser.command("Browser.getWindowForTarget", { targetId: popup.id });
      const parent = await browser.command("Browser.getWindowForTarget", { targetId: main.id });
      assert.notEqual(windowId, parent.windowId, "Narzędzie otworzyło kartę w tym samym oknie.");
      return popup;
    }
    await delay(65);
  }
  throw new Error("Narzędzie nie otworzyło osobnego okna.");
}

async function popupValue(popup, expression, capture) {
  const connection = new CdpConnection(popup.webSocketDebuggerUrl);
  await connection.connect();
  try {
    const { result, exceptionDetails } = await connection.command("Runtime.evaluate", {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
    if (capture) await screenshot(capture, connection);
    return result.value;
  } finally { connection.close(); }
}

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  const main = tabs.find(tab => tab.type === "page");
  page = new CdpConnection(main.webSocketDebuggerUrl);
  await page.connect();
  const errors = [];
  const external = [];
  page.onEvent = ({ method, params }) => {
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Network.requestWillBeSent" && /^https?:/.test(params.request.url)
      && new URL(params.request.url).origin !== origin) external.push(new URL(params.request.url).hostname);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Network.enable");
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
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.tools-published a'), link => ({name:link.textContent,url:link.href}))"), PUBLISHED_TOOLS);
  const sampleHtml = '<title>Test</title><h1>Kalkulator próbny</h1><script>addEventListener("message",e=>{if(e.data!=="probe")return;let scope;try{parent.document.body;scope="dostęp"}catch{scope="izolacja"}parent.postMessage(scope,"*")})</script>';
  await seedExistingHtml("Kalkulator próbny", "przykład.html", Buffer.from(sampleHtml));
  for (const { name, path } of samples) await seedExistingHtml(name, path.split(/[\\/]/).at(-1), await readFile(path));
  await page.command("Page.reload");
  await until("el('pin')");
  await evaluate(`enter(${JSON.stringify(TOOLS_ENTRY_CODE)})`);
  await until("button('Kalkulator próbny')");
  await evaluate("(() => {const open=window.open; try {window.open=()=>null; button('Kalkulator próbny').click()} finally {window.open=open}})()");
  await until("text().includes('Przeglądarka zablokowała nowe okno')");
  await evaluate("button('Kalkulator próbny').click()");
  const htmlPopup = await findPopup(port, main, tab => tab.title === "Kalkulator próbny");
  const result = await popupValue(htmlPopup, `new Promise(resolve => {
    const probe = setInterval(() => document.querySelector("iframe")?.contentWindow?.postMessage("probe", "*"), 40);
    const timeout = setTimeout(() => { clearInterval(probe); resolve(null) }, 3000);
    addEventListener("message", e => {
      if (e.source !== document.querySelector("iframe")?.contentWindow) return;
      clearInterval(probe);
      clearTimeout(timeout);
      resolve([e.origin, e.data, window.opener === null, document.querySelector("header a")?.download]);
    });
  })`, "osobne-okno-html");
  const popupState = await popupValue(htmlPopup, `({
    frame: document.querySelector("iframe")?.getAttribute("sandbox"),
    isolated: window.opener === null,
    download: document.querySelector("header a")?.download,
  })`);
  assert.equal(popupState.frame, "allow-scripts allow-forms allow-downloads allow-modals");
  assert.equal(popupState.isolated, true);
  assert.equal(popupState.download, "przykład.html");
  if (cspMode === "enforce") assert.equal(result, null, "Skrypt inline pliku HTML powinien podlegać CSP rodzica.");
  else assert.deepEqual(result, ["null", "izolacja", true, "przykład.html"]);
  assert.equal(await evaluate("document.querySelector('.tools-module iframe')"), null);
  await browser.command("Target.closeTarget", { targetId: htmlPopup.id });
  await evaluate("add('Adres przykład')");
  assert.deepEqual(await evaluate("Array.from(el('add-form').querySelectorAll('input, select'), input => input.type)"), ["text", "url"]);
  await screenshot("dodaj-link");
  await evaluate("el('address').value = 'javascript:alert(0)', el('add-form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }))");
  await until("text().includes('Podaj adres HTTPS lub HTTP')");
  const sampleUrl = origin + "/js/modules/narzedzia/store.js";
  await evaluate(`el('address').value = ${JSON.stringify(sampleUrl)}, el('add-form').requestSubmit()`);
  await until("text().includes('Zapisano „Adres przykład”')");
  assert.deepEqual(await evaluate("Array.from(el('local-list').querySelectorAll('a'), link => [link.textContent, link.target, link.rel])"),
    [["Adres przykład", "_blank", "noopener noreferrer"]]);
  await evaluate("el('local-list').querySelector('a').click()");
  const linkPopup = await findPopup(port, main, tab => tab.url === sampleUrl);
  assert.equal(await popupValue(linkPopup, "window.opener === null"), true);
  await browser.command("Target.closeTarget", { targetId: linkPopup.id });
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

  for (const { name, marker } of samples) {
    await evaluate(`button(${JSON.stringify(name)}).click()`);
    const popup = await findPopup(port, main, tab => tab.title === name);
    assert.equal(await popupValue(popup, `new Promise(resolve => {
      const interval = setInterval(() => {
        if (!document.querySelector("iframe")) return;
        clearInterval(interval);
        resolve(document.querySelector("iframe").srcdoc.includes(${JSON.stringify(marker)}));
      }, 50);
      setTimeout(() => { clearInterval(interval); resolve(false) }, 3000);
    })`), true);
    await browser.command("Target.closeTarget", { targetId: popup.id });
  }
  await screenshot("biblioteka");
  await writeFile(join(output, "result.json"), JSON.stringify({
    cspMode, legacyInlineScriptRan: result !== null, popupIsolated: popupState.isolated,
    legacyDownloadLink: Boolean(popupState.download), publishedLinks: PUBLISHED_TOOLS.length,
    localLinkOpenedInSeparateWindow: true, externalRequestsSent: 0,
  }, null, 2));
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
