import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parcelReferencePoint } from "../app/js/modules/dzialki/egib.js";
import { smallParcel } from "../tests/helpers/parcel-geometry.mjs";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";

const [browserPath, dataPath, requestedId] = process.argv.slice(2);
assert.ok(browserPath && Boolean(dataPath) === Boolean(requestedId),
  "Użycie: node scripts/parcel-label-smoke.mjs <Edge> [plik-lokalny.json identyfikator]");
const id = requestedId || "998877_6.0001.1/2";
const rows = dataPath ? JSON.parse(await readFile(dataPath, "utf8")).wfs : [{ id, geometry: smallParcel }];
const selected = rows.find(row => row.id === id);
assert.ok(selected, "Brak działki w danych testowych");
const target = parcelReferencePoint(selected.geometry);
assert.ok(target, "Brak punktu działki");
const directory = resolve(".local-results/parcel-label");
await mkdir(directory, { recursive: true });
const out = await mkdtemp(join(directory, "run-"));
const budget = await openSmokeBudget(join(directory, "budget.json"), "parcel-label");
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet przeglądarki"); }
finally { await budget.close(); }
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const profile = join(out, "profile");
const child = spawn(chooseBrowserPath({ explicitPath: browserPath }),
  buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const html = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/vendor/dzialki/leaflet-1.9.4/leaflet.css">'
  + '<link rel="stylesheet" href="/css/modules/map-layout.css"><link rel="stylesheet" href="/css/modules/dzialki.css">'
  + '<div id="map" style="width: 860px; height: 520px; background: #e8edef"></div><div id="panel"></div>'
  + '<script src="/vendor/dzialki/leaflet-1.9.4/leaflet.js"></script>';

async function scenario(rows, id, [lon, lat]) {
  const { mountEgibLayers } = await import("/js/modules/dzialki/egib-layers.js");
  const { parcelContainsPoint } = await import("/js/modules/dzialki/egib.js");
  const frame = document.querySelector("#map");
  const map = L.map(frame, { maxZoom: 22 }).setView([lat, lon], 21);
  for (const [pane, zIndex] of [["parcels", 300], ["buildings", 310], ["outline", 440], ["selection", 450], ["labels", 650]]) {
    map.createPane("dzialki-" + pane + "-pane").style.zIndex = zIndex;
  }
  const features = rows.map(row => ({ type: "Feature", properties: { id_dzialki: row.id }, geometry: row.geometry }));
  const controller = mountEgibLayers(document.querySelector("#panel"), {
    debounceMs: 0,
    getBackendStatus: () => ({ state: "ready" }),
    subscribeBackendStatus: () => () => {},
    async fetchImpl(url) {
      if (new URL(url).pathname === "/api/wfs") return Response.json({ features });
      const bbox = new URL(url).searchParams.get("BBOX").split(",").map(Number);
      const point = { lng: (bbox[0] + bbox[2]) / 2, lat: (bbox[1] + bbox[3]) / 2 };
      const row = rows.find(row => parcelContainsPoint(row.geometry, point));
      return new Response(row ? '<Attribute Name="Identyfikator działki">' + row.id + '</Attribute>' : "");
    },
  });
  controller.attach(map, L);
  const number = id.split(".").at(-1);
  const polygon = rows.find(row => row.id === id).geometry;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const readLabel = () => [...frame.querySelectorAll("[data-egib-label]")].find(node => node.textContent === number);
  for (let poll = 0; poll < 80 && !readLabel(); poll++) await wait(50);
  const label = readLabel();
  if (!label) throw new Error(controller.status.textContent);
  const frameRect = frame.getBoundingClientRect();
  const bounds = label.getBoundingClientRect();
  const pixel = { x: bounds.left + bounds.width / 2 - frameRect.left, y: bounds.top + bounds.height / 2 - frameRect.top };
  const displayPoint = map.containerPointToLatLng(pixel);
  const point = map.latLngToContainerPoint([lat, lon]);
  if (!parcelContainsPoint(polygon, displayPoint) || pixel.x < 0 || pixel.y < 0) {
    throw new Error("Środek tekstu leży poza wielokątem");
  }
  if (Math.hypot(pixel.x - point.x, pixel.y - point.y) > 2) throw new Error("Tekst przesunięty względem punktu");
  map.fire("click", { latlng: displayPoint });
  for (let poll = 0; poll < 50 && !frame.querySelector(".leaflet-popup-content"); poll++) await wait(40);
  if (!frame.querySelector(".leaflet-popup-content")?.textContent.includes(id)) throw new Error("Popup ma inną działkę");
  map.closePopup();
  await controller.setSelectionAt(displayPoint, true);
  if (controller.status.textContent !== "Zaznaczono tę działkę.") throw new Error(controller.status.textContent);
  return { label: number, popupId: id, selected: true, labelOffsetPx: Math.hypot(pixel.x - point.x, pixel.y - point.y) };
}

let browser, page;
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
    if (local && new URL(request.url).pathname === "/parcel-label") {
      void page.command("Fetch.fulfillRequest", {
        requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(html).toString("base64"),
      }).catch(() => {});
    } else {
      void page.command(local ? "Fetch.continueRequest" : "Fetch.failRequest", local
        ? { requestId } : { requestId, errorReason: "BlockedByClient" }).catch(() => {});
    }
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.navigate", { url: origin + "/parcel-label" });
  const result = await page.command("Runtime.evaluate", {
    expression: "(async()=>{while(!window.L)await new Promise(r=>setTimeout(r,50));return (" + scenario.toString()
      + ")(" + JSON.stringify(rows) + "," + JSON.stringify(id) + "," + JSON.stringify(target) + ");})()",
    returnByValue: true, awaitPromise: true,
  }, 15000);
  assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
  const mapRect = await page.command("Runtime.evaluate", {
    expression: '(()=>{const r=document.querySelector("#map").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1};})()',
    returnByValue: true,
  });
  const image = await page.command("Page.captureScreenshot", { format: "png", clip: mapRect.result.value });
  await writeFile(join(out, "parcel-label.png"), Buffer.from(image.data, "base64"));
  await writeFile(join(out, "result.json"), JSON.stringify(result.result.value, null, 2));
  console.log("PASS położenie numeru, popup i zaznaczenie działki. " + out);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
