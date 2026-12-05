import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";

const edge = chooseBrowserPath({ explicitPath: process.argv[2] });
assert.ok(edge, "Podaj ścieżkę do Edge.");
const nativeZoom = Number(process.argv[3] ?? 0);
assert.ok([0, 2, 4].includes(nativeZoom), "Podaj skalę przeglądarki 2 albo 4.");
const target = resolve(".local-results/popup-stress");
await mkdir(target, { recursive: true });
const out = await mkdtemp(join(target, "run-"));
const profile = join(out, "profile");
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
if (nativeZoom) {
  const preferences = join(profile, "Default");
  await mkdir(preferences, { recursive: true });
  const zoom = { zoom_level: Math.log(nativeZoom) / Math.log(1.2), last_modified: String(Date.now() * 1000 + 11644473600000000) };
  await writeFile(join(preferences, "Preferences"), JSON.stringify({
    partition: { per_host_zoom_levels: { x: { "127.0.0.1": zoom } } },
  }));
}
const args = buildBrowserLaunchArgs({ headed: true, profile });
const child = spawn(edge, [...args, "--start-maximized", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"], { stdio: "ignore" });
let browser, page;

const markup = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/vendor/dzialki/leaflet-1.9.4/leaflet.css">
<link rel="stylesheet" href="/css/modules/map-layout.css">
<style>body{margin:0;font:14px sans-serif}#map{margin:16px;width:calc(100vw - 32px);height:calc(100dvh - 32px);background:#dfecef}</style>
<div id="map"></div><script src="/vendor/dzialki/leaflet-1.9.4/leaflet.js"></script>`;

async function setup() {
  const { fitOpenMapPopup, mapPopupOptions } = await import("/js/location/map-popup.js");
  const { enablePreciseMapZoom } = await import("/js/location/map-zoom.js");
  const map = L.map("map", { zoomControl: false, fadeAnimation: false }).setView([53.78, 20.48], 16);
  fitOpenMapPopup(map);
  enablePreciseMapZoom(map);
  const el = (tag, text, parent) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent?.append(node);
    return node;
  };
  window.stress = {
    map,
    open(fx, fy, name) {
      const { x, y } = map.getSize();
      const body = el("section");
      el("h4", "Uchwała " + "najnieprawdopodobniejszym".repeat(12), body);
      const link = el("a", "https://example.test/" + "wieloczłonowynumer".repeat(18), body);
      link.href = "#fixture-link";
      const legend = el("img", null, body);
      legend.width = 1200;
      legend.height = 24;
      legend.alt = "Przykładowa legenda";
      legend.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='24'%3E%3Crect width='1200' height='24' fill='teal'/%3E%3C/svg%3E";
      const fields = el("dl", null, body), list = el("ul", null, body);
      for (let i = 0; i < 32; i++) {
        el("dt", "Pole " + (i + 1), fields);
        el("dd", "Wartość z planu gminnego", fields);
        if (i < 16) el("li", "RWDZ " + (i + 1), list);
      }
      el("li", "Wielkopowierzchniowainfrastrukturanieruchomości", el("ol", null, list.lastElementChild));
      const row = el("tr", null, el("table", null, body));
      el("td", "nieprzerwanetreści".repeat(20), row);
      el("td", "Numer uchwały", row);
      for (let i = 0; i < 6; i++) el("p", "Bardzo długa nazwa uchwały i powtarzalne zapisy planu miejscowego.", body);
      const button = el("button", "Ostatni wiersz i przycisk", body);
      button.onclick = () => { body.dataset.clicked = "true"; };
      document.title = name;
      L.popup(mapPopupOptions(map)).setLatLng(map.containerPointToLatLng([x * fx, y * fy])).setContent(body).openOn(map);
    },
    measure() {
      const popup = document.querySelector(".leaflet-popup");
      const content = popup.querySelector(".leaflet-popup-content");
      const close = popup.querySelector(".leaflet-popup-close-button");
      const mapBounds = map.getContainer().getBoundingClientRect();
      const within = bounds => bounds.left >= Math.max(0, mapBounds.left) + 7.5
        && bounds.top >= Math.max(0, mapBounds.top) + 7.5
        && bounds.right <= Math.min(innerWidth, mapBounds.right) - 7.5
        && bounds.bottom <= Math.min(innerHeight, mapBounds.bottom) - 7.5;
      const wide = [content, ...content.querySelectorAll("*")].filter(node =>
        node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1).map(node => node.localName);
      const button = content.querySelector("button");
      if (!window.stress.keyboard) content.scrollTop = content.scrollHeight;
      const last = button.getBoundingClientRect();
      const scroller = content.getBoundingClientRect();
      const actionable = document.elementFromPoint(last.x + last.width / 2, last.y + last.height / 2) === button;
      button.click();
      return {
        wide,
        fits: [popup, close, popup.querySelector(".leaflet-popup-tip-container")].every(node => within(node.getBoundingClientRect())),
        bottom: content.scrollTop > 0 && last.top >= scroller.top - 1 && last.bottom <= scroller.bottom + 1,
        actionable: actionable && button.parentNode.dataset.clicked === "true",
        coordinates: { x: scroller.left + 5, y: scroller.top + 5 },
        focused: document.activeElement === content,
        scrollTop: content.scrollTop,
        elements: [mapBounds, ...[popup, close, popup.querySelector(".leaflet-popup-tip-container")].map(node => node.getBoundingClientRect())]
          .map(({ left, top, right, bottom }) => [left, top, right, bottom]),
      };
    },
  };
  return true;
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function metrics(width, height, dpr = 1) {
  await page.command("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: false });
  await evaluate("new Promise(resolve => setTimeout(resolve, 120))");
}

async function capture(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(out, name + ".png"), Buffer.from(data, "base64"));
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
    const reply = request.url === origin + "/popup-stress" ? page.command("Fetch.fulfillRequest", {
      requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html;charset=utf-8" }],
      body: Buffer.from(markup).toString("base64"),
    }) : request.url.startsWith(origin + "/") ? page.command("Fetch.continueRequest", { requestId })
      : page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    void reply.catch(() => {});
  };
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  const baseDpr = await evaluate("devicePixelRatio");
  await page.command("Page.navigate", { url: origin + "/popup-stress" });
  await evaluate("(async () => { while (!window.L) await new Promise(resolve => setTimeout(resolve, 50)); return (" + setup + ")(); })()");
  if (nativeZoom) {
    const viewport = await evaluate("({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,visualScale:visualViewport.scale})");
    assert.ok(Math.abs(viewport.dpr / baseDpr - nativeZoom) < .02 && viewport.visualScale === 1, JSON.stringify(viewport));
    const outcomes = [];
    for (const [index, [x, y]] of [[.5,.5],[.01,.01],[.99,.99]].entries()) {
      await evaluate(`stress.keyboard=true; stress.open(${x},${y},"Test klawiatury popupu")`);
      const before = await evaluate("stress.measure()");
      for (const [key, code] of [["PageDown",34],["End",35]]) {
        await page.command("Input.dispatchKeyEvent", { type:"keyDown", key, code:key, windowsVirtualKeyCode:code });
        await page.command("Input.dispatchKeyEvent", { type:"keyUp", key, code:key, windowsVirtualKeyCode:code });
        if (key === "PageDown") assert.ok(await evaluate("stress.measure().scrollTop") > before.scrollTop);
      }
      const end = await evaluate("stress.measure()");
      if (index === 0) await capture("native-" + nativeZoom*100 + "-koniec").catch(() => {});
      await page.command("Input.dispatchKeyEvent", { type:"keyDown", key:"Escape", code:"Escape", windowsVirtualKeyCode:27 });
      const closed = await evaluate("!document.querySelector('.leaflet-popup')");
      outcomes.push({ index, before, end, closed, pass:before.focused && before.fits && end.fits
        && end.bottom && end.actionable && end.wide.length === 0 && closed });
    }
    await writeFile(join(out, "native-zoom.json"), JSON.stringify({ nativeZoom, viewport, outcomes }, null, 2));
    console.log(out, outcomes.filter(result => result.pass).length + "/" + outcomes.length, JSON.stringify(viewport));
    assert.ok(outcomes.every(result => result.pass));
    process.exitCode = 0;
  } else {
  const sizes = [[1366, 768, 1], [768, 1024, 1], [390, 844, 1], [320, 568, 1], [844, 390, 1], [683, 384, 2], [341, 192, 4], [320, 140, 1]];
  const positions = [[.5,.5], [.01,.5], [.99,.5], [.5,.01], [.5,.99], [.01,.01], [.99,.01], [.01,.99], [.99,.99]];
  const outcomes = [];
  for (const [width, height, dpr] of sizes) {
    await metrics(width, height, dpr);
    for (const [index, [x, y]] of positions.entries()) {
      await evaluate(`stress.open(${x},${y}, "Popup stress")`);
      const result = await evaluate("stress.measure()");
      if (index === 0) {
        await evaluate("document.querySelector('.leaflet-popup-content').scrollTop = 0");
        const { x, y } = result.coordinates;
        await page.command("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: 210, modifiers: 8 });
        await new Promise(resolve => setTimeout(resolve, 250));
        result.wheel = await evaluate("document.querySelector('.leaflet-popup-content').scrollTop > 0 && stress.map.getZoom() === 16");
        if (dpr === 1 && [1366, 390, 320].includes(width)) {
          await capture(width + "x" + height);
          await evaluate("stress.measure()");
          await capture(width + "x" + height + "-koniec");
        }
        await page.command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
      } else {
        const { x, y } = await evaluate("document.querySelector('.leaflet-popup-close-button').getBoundingClientRect().toJSON()");
        await page.command("Input.dispatchMouseEvent", { type: "mousePressed", x: x + 20, y: y + 20, button: "left", clickCount: 1 });
        await page.command("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + 20, y: y + 20, button: "left", clickCount: 1 });
      }
      result.closed = await evaluate("!document.querySelector('.leaflet-popup')");
      const pass = result.wide.length === 0 && result.fits && result.bottom && result.actionable && result.closed && result.wheel !== false;
      outcomes.push({ width, height, dpr, index, pass, ...result });
      if (!result.closed) await evaluate("void stress.map.closePopup()");
    }
  }
  await metrics(1366, 768);
  await evaluate("stress.open(.99,.01,'Zmiana rozmiaru')");
  await metrics(320, 568);
  const resize = await evaluate("stress.measure()");
  const resizePass = resize.fits && resize.bottom && !resize.wide.length;
  await writeFile(join(out, "results.json"), JSON.stringify({ outcomes, resize: { ...resize, pass: resizePass } }, null, 2));
  console.log(out, outcomes.filter(result => result.pass).length + "/" + outcomes.length, "resize", resizePass,
    JSON.stringify(outcomes.filter(result => !result.pass).slice(0, 3)));
  assert.ok(outcomes.every(result => result.pass) && resizePass);
  }
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
