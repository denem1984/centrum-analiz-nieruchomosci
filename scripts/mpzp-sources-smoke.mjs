import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { isAllowedPlanningRequest } from "./planning-allowlist.mjs";

// Supply a point with a published municipal drawing; parcel details stay in local output.
const [browserPath, latitude, longitude, id] = process.argv.slice(2);
const lat = Number(latitude), lng = Number(longitude);
assert.ok(browserPath && lat > 49 && lat < 55 && lng > 14 && lng < 25 && /^\d{6}_\d\.\d{4}\.[\d/.-]+$/.test(id),
  "Użycie: node scripts/mpzp-sources-smoke.mjs <Edge> <lat> <lon> <id działki>");
const dir = resolve(".local-results/mpzp-sources");
await mkdir(dir, { recursive: true });
const out = await mkdtemp(join(dir,"run-"));
const budget = await openSmokeBudget(join(dir,"budget.json"), "mpzp-sources");
if (!await budget.reserveLaunch()) { await budget.close(); throw new Error("Wyczerpano budżet przeglądarki."); }
const server = createStaticServer();
server.listen(0,"127.0.0.1");
await once(server,"listening");
const origin = "http://127.0.0.1:" + server.address().port;
const child = spawn(chooseBrowserPath({ explicitPath: browserPath }),buildBrowserLaunchArgs({headed:true,profile:join(out,"profile")}),{stdio:"ignore"});
let browser, page;
async function scenario(mode, point, id) {
  const { mountPlanningLayers } = await import("/js/modules/dzialki/planning-layers.js");
  const { captureReportMap } = await import("/js/modules/dzialki/report-snapshot.js");
  const frame = document.querySelector("#map"), controls = document.querySelector("#panel");
  controls.replaceChildren();
  const map = L.map(frame,{zoomControl:false}).setView(point,17);
  let planningLayers = {mpzp:true};
  const controller = mountPlanningLayers(controls, { document, readState:()=>({planningLayers}),
    writeState:s=>{planningLayers=s.planningLayers;}, getBackendStatus:()=>({state:mode==="normal"?"ready":"error"}),
    checkBackend:async()=>({state:"error"}), subscribeBackendStatus:()=>()=>{},
    fetchImpl:async(url, options) => {
      if (["municipal","city-service"].includes(mode) && String(url).includes("KrajowaIntegracjaMiejscowych")) return new Response("<html>Błąd MapServer</html>");
      if (!id && String(url).includes("KrajowaIntegracjaEwidencjiGruntow")) return new Response("<FeatureInfoResponse/>");
      if (mode === "transparent" && new URL(url).searchParams.get("request")==="GetMap" && String(url).includes("KrajowaIntegracjaMiejscowych")) {
        const blank=document.createElement("canvas");
        blank.width=blank.height=1024;
        return new Response(await new Promise(resolve=>blank.toBlob(resolve)));
      }
      return fetch(url,options);
    } });
  controller.attach(map,L);
  const position = L.latLng(point);
  const popup = controller.extendPopup("Działka", {latlng:position}, {parcel:{id}});
  const target = L.popup({autoPan:false}).setLatLng(position).setContent(popup).openOn(map);
  controller.onPopupOpen(target);
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  try {
    let source, pixels, nearbyMarks;
    for (let i=0;i<240;i++) {
      const tiles=[...frame.querySelectorAll("canvas.leaflet-tile-loaded")];
      const p=map.latLngToContainerPoint(position), f=frame.getBoundingClientRect();
      const tile=tiles.find(t=>{const r=t.getBoundingClientRect();return p.x+f.left>=r.left && p.x+f.left<r.right && p.y+f.top>=r.top && p.y+f.top<r.bottom;});
      if (tile) {
        source=tile.dataset.mpzpSource;
        const r=tile.getBoundingClientRect(), ctx=tile.getContext("2d");
        const x=Math.floor((f.left+p.x-r.left)*tile.width/r.width), y=Math.floor((f.top+p.y-r.top)*tile.height/r.height);
        pixels=ctx.getImageData(x,y,1,1).data[3];
        const area=ctx.getImageData(Math.max(0,x-64),Math.max(0,y-64),128,128).data;
        nearbyMarks=area.some((value,index)=>index%4===3 && value>0);
      }
      if((pixels || (!id && nearbyMarks)) && ["ready","incomplete"].includes(popup.querySelector("section").dataset.state)) break;
      await wait(250);
    }
    await wait(350); // Leaflet fades in freshly decoded tiles.
    const shot=await captureReportMap(frame,new AbortController().signal);
    return {source,pixels,nearbyMarks,state:popup.querySelector("section").dataset.state,popup:popup.textContent,
      planning:shot.visiblePlanningLayers ?? shot.planningLayers, image:shot.image};
  } finally {controller.cleanup();map.remove();}
}
try {
  const {port,version}=await waitForDebugger(join(out,"profile"),child);
  browser=new CdpConnection(version.webSocketDebuggerUrl); await browser.connect();
  const tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  page=new CdpConnection(tabs.find(t=>t.type==="page").webSocketDebuggerUrl);await page.connect();
  const html='<link rel="stylesheet" href="/vendor/dzialki/leaflet-1.9.4/leaflet.css"><div id="map" style="width:640px;height:400px"></div><div id="panel"></div><script src="/vendor/dzialki/leaflet-1.9.4/leaflet.js"></script>';
  page.onEvent=async ({method,params})=>{
    if(method!=="Fetch.requestPaused")return;
    const {requestId,request}=params;
    try {
      if(request.url===origin+"/smoke") return await page.command("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"text/html; charset=utf-8"}],body:Buffer.from(html).toString("base64")});
      if(new URL(request.url).origin===origin || (isAllowedPlanningRequest(request.url,request.method) && await budget.reserveRequest(request.url))) {
        return await page.command("Fetch.continueRequest",{requestId});
      }
      console.log("Zablokowany adres:", new URL(request.url).pathname);
      await page.command("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
    } catch { /* The tab can close with a pending resource. */ }
  };
  await page.command("Fetch.enable",{patterns:[{urlPattern:"http*"}]});
  await page.command("Page.navigate",{url:origin+"/smoke"});
  for(const mode of ["normal","municipal","transparent","national-point","city-service"]) {
    const args = ["national-point","city-service"].includes(mode) ? [mode,[50.06,19.94],null] : [mode,[lat,lng],id];
    const {result,exceptionDetails}=await page.command("Runtime.evaluate",{expression:
      "(async()=>{while(!window.L)await new Promise(r=>setTimeout(r,50)); return ("+scenario.toString()+")("+args.map(value=>JSON.stringify(value)).join(",")+");})()",returnByValue:true,awaitPromise:true},100000);
    if(exceptionDetails)throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    const {image,...outcome}=result.value;
    await writeFile(join(out,mode+".png"),Buffer.from(image.split(",")[1],"base64"));
    console.log(JSON.stringify(outcome));
    assert.ok(outcome.nearbyMarks && outcome.popup.includes("MPZP:") && outcome.planning?.includes("mpzp"));
    if(args[2])assert.ok(outcome.pixels>0);
    if(["municipal","city-service"].includes(mode))assert.equal(outcome.source,"WMS gminny");
    if(mode==="transparent")assert.match(outcome.source,/WMS gminny/);
    if(!args[2])assert.match(outcome.popup,/Przeznaczenie we wskazanym punkcie/);
  }
  console.log("Sprawdzono rysunek, popup i obraz raportu:",out);
} finally {
  await browser?.command("Browser.close",{},2000).catch(()=>{});
  page?.close();browser?.close();if(!browser)child.kill();
  server.close();await budget.close();
}
