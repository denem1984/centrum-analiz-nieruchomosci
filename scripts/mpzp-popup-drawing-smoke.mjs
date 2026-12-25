import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { CdpConnection, buildBrowserLaunchArgs, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { planningSmokeFixture } from "./planning-smoke-fixtures.mjs";
import { createStaticServer } from "./serve.mjs";
import { mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";

const [browserPath, output = ".local-results/mpzp-popup-drawing", publicData] = process.argv.slice(2);
assert.ok(browserPath, 'Użycie: node scripts/mpzp-popup-drawing-smoke.mjs "<Edge>" [katalog-wyników] [lokalne-geometry.json]');
const parent = resolve(output);
await mkdir(parent, { recursive: true });
const out = await mkdtemp(join(parent, "edge-"));
const budget = await openSmokeBudget(join(parent, "budget.json"), "mpzp-popup-drawing");
assert.ok(await budget.reserveLaunch());
const fake = { type: "Polygon", coordinates: [[[16.7375,53.1498],[16.7385,53.1498],[16.7385,53.1508],[16.7375,53.1508],[16.7375,53.1498]]] };
const geometry = publicData ? JSON.parse(await readFile(publicData, "utf8")).geometry : fake;
const source = { endpoint: "https://mpzp.igeomap.pl/cgi-bin/281803", layers: ["app.RysunkiAktuPlanowania.MPZP"], crs: "EPSG:4326" };
const drawing = mpzpDrawing(geometry, source);
const server = createStaticServer({ cspMode: "report-only" });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(out, "profile");
const child = spawn(chooseBrowserPath({ explicitPath: browserPath }), buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const fixturePage = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/vendor/dzialki/leaflet-1.9.4/leaflet.css">'
  + '<link rel="stylesheet" href="/css/modules/map-layout.css"><link rel="stylesheet" href="/css/modules/dzialki.css">'
  + '<div id="map" style="width:900px;height:660px;background:#dce7e7"></div><script src="/vendor/dzialki/leaflet-1.9.4/leaflet.js"></script>';
let browser, page, requests = 0;
async function evaluate(expression, awaitPromise = false) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
  return result.value;
}
async function waitFor(expression) {
  for (let i = 0; i < 160; i++) {
    if (await evaluate(expression)) return;
    await delay(80);
  }
  throw new Error("Nie spełniono: " + expression);
}
async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(out, name), Buffer.from(data, "base64"));
}
try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  const reply = (requestId, body, type) => page.command("Fetch.fulfillRequest", {
    requestId, responseCode: 200, responseHeaders: [
      { name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "*" },
    ], body: Buffer.from(body).toString("base64"),
  });
  page.onEvent = async ({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    try {
      if (request.url === origin + "/fixture") return await reply(requestId, fixturePage, "text/html; charset=utf-8");
      if (new URL(request.url).origin === origin) return await page.command("Fetch.continueRequest", { requestId });
      if (request.method === "GET" && request.url === drawing.url) {
        requests++;
        if (publicData && await budget.reserveRequest(request.url)) return await page.command("Fetch.continueRequest", { requestId });
        return await page.command("Fetch.fulfillRequest", { requestId, ...planningSmokeFixture(request.url) });
      }
      return await page.command("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
    } catch { /* The tab can close with a pending request. */ }
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/fixture" });
  await waitFor("typeof L !== 'undefined'");
  const payload = JSON.stringify({ geometry, parcelId: "998877_2.0001.12/3", drawingSource: source, plans: [{ tytul: "Plan testowy" }] });
  await evaluate('(async()=>{const {renderMpzp}=await import("/js/modules/dzialki/planning-popup.js");'
    + 'const {mapPopupOptions,fitOpenMapPopup}=await import("/js/location/map-popup.js");'
    + 'const map=L.map("map").setView([53,17],16);fitOpenMapPopup(map,{resizable:true});window.resizeTestMap=map;const data=' + payload + ';'
    + 'const root=document.createElement("section");root.className="dzialki-planning-popup";'
    + 'const show=(d)=>{root.replaceChildren();renderMpzp(document,root,d); return root.textContent;};'
    + 'window.mpzpPreview=()=>show(data);const summary=show({...data,plans:[{tytul:"Plan testowy",zone:"3U – Usługi"}],'
    + 'mpzp:{strefy:[{etykieta:"4MN",opis:"Mieszkania"},{etykieta:"1KD",opis:"Droga"}]}});'
    + 'L.popup(mapPopupOptions(map)).setContent(root).setLatLng([53,17]).openOn(map);return summary;})()', true);
  const symbols = await evaluate('document.querySelector(".dzialki-planning-popup").textContent');
  for (const symbol of ["3U", "4MN", "1KD"]) assert.ok(symbols.includes(symbol) && symbols.indexOf(symbol) < symbols.indexOf("Plan testowy"));
  assert.equal(await evaluate('!!document.querySelector(".dzialki-mpzp-drawing")'), false);
  await delay(250);
  await screenshot("01-oznaczenia.png");
  assert.equal(requests, 0);
  await evaluate("window.mpzpPreview()");
  await waitFor('Boolean(document.querySelector(".dzialki-mpzp-drawing-view path")?.getAttribute("d"))');
  assert.equal(requests, 1);
  assert.equal(await evaluate('document.querySelector(".dzialki-mpzp-drawing-view path").getAttribute("d")'), drawing.outline);
  await waitFor('(()=>{const popup=document.querySelector(".leaflet-popup"),map=document.querySelector("#map");'
    + 'return popup.getBoundingClientRect().top>=map.getBoundingClientRect().top+7;})()');
  await screenshot("02-rysunek-i-obrys.png");
  const large = expression => evaluate("(()=>{const dialog=document.querySelector(\"dialog.dzialki-mpzp-large\"),popup=document.querySelector(\".dzialki-planning-popup\");return " + expression + ";})()");
  await evaluate('document.querySelector(".dzialki-mpzp-drawing-view img").click()');
  await waitFor('Boolean(document.querySelector("dialog.dzialki-mpzp-large img")?.naturalWidth)');
  assert.ok(await large("dialog.open&&dialog.scrollHeight<=dialog.clientHeight&&dialog.querySelectorAll(\"input\").length===2&&!popup.querySelector(\"input\")"),
    "rysunek i pola mieszczą się w oknie bez przewijania");
  await screenshot("02b-cale-okno.png");
  await large("(()=>{const input=dialog.querySelector(\"input\");input.value=\"3MN\";input.dispatchEvent(new Event(\"input\",{bubbles:true}));input.focus();})()");
  for (const type of ["keyDown", "keyUp"]) await page.command("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor('!document.querySelector("dialog")');
  assert.equal(await large("popup.querySelector(\"input\").value"), "3MN", "Escape zamyka okno, a popup i wpis zostają");
  assert.equal(requests, 1, "duży widok nie pobiera obrazu ponownie");
  const saved = await evaluate("(async () => {"
    + "const { captureReportMap } = await import('/js/modules/dzialki/report-snapshot.js');"
    + "const { planDrawing } = await import('/js/modules/dzialki/mpzp-symbol.js');"
    + "const id='998877_2.0001.12/3',block=document.querySelector('.dzialki-mpzp-drawing'),popup=document.querySelector('.leaflet-popup');"
    + "const place=()=>JSON.stringify(popup.getBoundingClientRect()),before=place();"
    + "const capture=()=>captureReportMap(document.getElementById('map'), new AbortController().signal);"
    + "const toggle=async open=>{block.open=open;await new Promise(done=>setTimeout(done,150));};"
    + "const shot=await capture(),same=before===place();"
    + "const img=new Image();img.src=planDrawing(id).image;await img.decode();"
    + "const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);"
    + "const data=ctx.getImageData(0,0,c.width,c.height).data;let blue=0,clear=0;"
    + "for(let i=0;i<data.length;i+=4){if(data[i]<20&&data[i+1]>75&&data[i+1]<130&&data[i+2]>155)blue++;if(data[i+3]<255)clear++;}"
    + "await toggle(false);const closed=planDrawing(id),closedId=(await capture()).drawingParcelId??null;await toggle(true);"
    + "return {map:shot.image,same,id:shot.drawingParcelId,size:[img.width,img.height],blue,clear,closed,closedId,again:Boolean(planDrawing(id))};})()", true);
  await writeFile(join(out, "02c-mapa-w-raporcie.png"), Buffer.from(saved.map.split(",")[1], "base64"));
  delete saved.map;
  assert.ok(saved.same, "zapis mapy nie zmienia popupu na ekranie");
  assert.equal(saved.id, "998877_2.0001.12/3");
  assert.deepEqual([saved.size, saved.clear, saved.closed, saved.closedId, saved.again], [[620, 420], 0, null, null, true],
    "cały rysunek trafia do raportu, a zwinięty jest pomijany");
  assert.ok(saved.blue > 100, "obrys działki jest częścią rysunku w raporcie");
  await evaluate('(()=>{const root=document.querySelector(".dzialki-planning-popup");for(let i=0;i<38;i++){'
    + 'const p=document.createElement("p");p.textContent="Fikcyjna treść do pomiaru wysokości "+i;root.append(p);}return true;})()');
  const metrics = () => evaluate('(()=>{const b=document.querySelector(".leaflet-popup-content"),p=b.closest(".leaflet-popup").getBoundingClientRect();'
    + 'const t=document.querySelector(".analysis-map-popup-resize").getBoundingClientRect(),m=document.querySelector("#map").getBoundingClientRect();'
    + 'return {width:b.clientWidth,height:b.clientHeight,handle:{x:t.left+t.width/2,y:t.top+t.height/2},'
    + 'inside:p.left>=m.left+7&&p.right<=m.right-7&&p.top>=m.top+7&&p.bottom<=m.bottom-7,'
    + 'center:window.resizeTestMap.getCenter()};})()');
  await delay(120);
  const normal = await metrics();
  const end = { x: normal.handle.x + 115, y: Math.min(646, normal.handle.y + 105) };
  await page.command("Input.dispatchMouseEvent", { type: "mousePressed", ...normal.handle, button: "left", buttons: 1, clickCount: 1 });
  await page.command("Input.dispatchMouseEvent", { type: "mouseMoved", ...end, button: "left", buttons: 1 });
  await page.command("Input.dispatchMouseEvent", { type: "mouseReleased", ...end, button: "left", clickCount: 1 });
  await delay(180);
  const resized = await metrics();
  assert.ok(resized.width >= normal.width + 90 && resized.height >= normal.height + 30 && resized.inside,
    "przeciągnięcie powiększa szerokość i wysokość w granicach mapy: " + JSON.stringify({ normal, resized }));
  assert.deepEqual(resized.center, normal.center);
  await page.command("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await page.command("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await delay(120);
  const keyboard = await metrics();
  assert.ok(keyboard.width >= resized.width + 25 && keyboard.inside, "strzałka powiększa okno przy uchwycie");
  await screenshot("03-powiekszony-popup.png");
  await evaluate('document.querySelector(".analysis-map-popup-resize").click()');
  await delay(130);
  const max = await metrics();
  assert.ok(max.width > keyboard.width && max.inside);
  await evaluate('document.querySelector(".analysis-map-popup-resize").click()');
  await delay(130);
  const reset = await metrics();
  assert.ok(reset.width <= 380 && reset.width < max.width && reset.height === normal.height && reset.inside,
    "przywrócenie domyślnego limitu rozmiaru po doładowaniu treści");

  await writeFile(join(out, "wynik.json"), JSON.stringify({ symbols, drawing: drawing.url, requests, publicRaster: Boolean(publicData), saved, normal, resized, keyboard, max, reset }, null, 2));
  console.log("PASS duży widok, rysunek i obrys do raportu, zwinięcie, przeciąganie, klawiatura i granice popupu. " + out);
} finally {
  await budget.close();
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
