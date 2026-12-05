import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createStaticServer } from "../scripts/serve.mjs";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { BACKENDS } from "../app/js/config.js";
import { encodeContext } from "../app/js/context.js";
import { createRcnDemo } from "../app/js/modules/rcn/demo.js";
import { ADDRESS_URL } from "../app/js/modules/podobne/client.js";
import { buildBrowserLaunchArgs, CdpConnection, waitForDebugger } from "../scripts/browser-smoke.mjs";
import { openSmokeBudget } from "../scripts/smoke-budget.mjs";

const ratio = Number(process.argv[3] ?? 2);
assert.ok([2,4].includes(ratio), "Podaj skalę przeglądarki 2 albo 4.");
const host = "127.0.0.1";
const server = createStaticServer({ cspReportOnly: true });
server.listen(0, host);
await once(server, "listening");
const origin = "http://" + host + ":" + server.address().port;
const task="audyt-klawiatura-i-zoom";
const root=resolve(".local-results",task);
await mkdir(root,{recursive:true});
const out=await mkdtemp(join(root,"run-"));
const budget=await openSmokeBudget(resolve(root,"budget.json"),task);
const mockRcn=createRcnDemo();
const title="Adres testowy "+ "Bardzodługanazwaprzykładowejnieruchomości".repeat(24) + " " + "ulica Przykładowa ".repeat(28);
const detail="Opis testowy "+ "Powiat i województwo danych przykładowych ".repeat(30) + " KONIEC-DANYCH-PODOBNYCH";
const typed="Adres kontrolny popupu";
const context=encodeContext({version:"2",source:"start",kind:"miejscowosc",match:"exact",
  voivodeship:{code:"28",name:"warmińsko-mazurskie"},powiat:{code:"2862",name:"Olsztyn"},
  gmina:{terc7:"2862011",name:"Olsztyn",kind:1},place:{simc7:"0964465",name:"Olsztyn",terc7:"2862011"},
  point:{lat:53.778,lon:20.48,role:"place",crs:"EPSG:4326"}}).encoded;
const reports=[],errors=[],documents=[],fixture={rcn:0,podobne:0};
const transparent=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6X8G2cAAAAASUVORK5CYII=","base64");
let child,page,browser;

async function evaluate(expression){
  const {result,exceptionDetails}=await page.command("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
  if(exceptionDetails)throw new Error(exceptionDetails.exception?.description??exceptionDetails.text);
  return result.value;
}
async function until(expression, ms=12000){
  const end=Date.now()+ms;
  do{
    const value=await evaluate(expression);if(value)return value;
    await wait(100);
  }while(Date.now()<end);
  throw new Error("Brak oczekiwanego stanu: "+expression);
}
async function screenshot(name){
  const {data}=await page.command("Page.captureScreenshot",{format:"png"},12000);
  await writeFile(join(out,name+".png"),Buffer.from(data,"base64"));
}
function synthetic(requestId, data, mime="application/json"){
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data));
  return page.command("Fetch.fulfillRequest",{requestId,responseCode:200,body:bytes.toString("base64"),
    responseHeaders:[{name:"Content-Type",value:mime},{name:"Access-Control-Allow-Origin",value:"*"}]});
}
const markerPath="/api/search";
async function routeRequest({request,requestId,resourceType}){
  const url=new URL(request.url);
  if(request.method!=="GET")return page.command("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
  if (url.origin===origin) {
    return page.command("Fetch.continueRequest",{requestId});
  }
  if(Object.values(BACKENDS).some(item=>url.href===item.baseUrl+item.healthPath))return synthetic(requestId,{ok:true});
  if(url.origin===BACKENDS.RCN.baseUrl){
    const paths=new Set([markerPath,"/api/geocode","/api/teryt/voivodeships","/api/teryt/powiaty","/api/teryt/gminy","/api/teryt/miejscowosci","/api/place_suggest"]);
    if(paths.has(url.pathname)){
      const sample=await (await mockRcn(url.pathname+url.search)).json();
      if(url.pathname===markerPath){
        fixture.rcn+=1;
        sample.records=sample.records.filter(row=>row.lat!==null).map((row,index,rows)=>index===rows.length-1
          ? {...row,address:title,price_source:"Cena z rekordu przykładowego"} : row);
      }
      return synthetic(requestId,sample);
    }
  }
  if(url.origin+url.pathname===ADDRESS_URL&&url.searchParams.get("request")==="GetAddress"&&url.searchParams.get("address")===typed){
    fixture.podobne+=1;
    return synthetic(requestId,{results:{1:{city:"Olsztyn",street:title,number:"1",x:"595000",y:"730000",jednostka:"{adres,"+detail+"}"}}});
  }
  if(url.hostname==="mapy.geoportal.gov.pl" && url.searchParams.get("REQUEST")==="GetFeatureInfo" && url.pathname.includes("KrajowaIntegracjaMiejscowych")){
    const html="<table><tr><th>Nazwa MPZP</th><th>Oznaczenie</th><th>opis_oznac</th></tr><tr><td>"+title+"</td><td>9U</td><td>"+detail+"</td></tr></table>";
    return synthetic(requestId,Buffer.from(html),"text/html");
  }
  if(url.origin===BACKENDS.Dzialki.baseUrl && url.pathname==="/api/mpzp-gmina-info")return synthetic(requestId,{exists:false,plans:[]});
  if(url.hostname.endsWith(".gugik.gov.pl") && url.pathname.includes("KrajowaIntegracjaEwidencji"))return synthetic(requestId,Buffer.from("<FeatureCollection/>"),"text/xml");
  if(url.hostname==="mapy.geoportal.gov.pl" && url.pathname.endsWith("/0/query"))return synthetic(requestId,{features:[{attributes:{teryt:"2862011"}}]});
  if(url.hostname==="mapy.geoportal.gov.pl" && url.searchParams.get("request")==="GetMap")return synthetic(requestId,transparent,"image/png");
  if(resourceType==="Image"&&["tile.openstreetmap.org","server.arcgisonline.com","mapy.geoportal.gov.pl"].includes(url.hostname)){
    return synthetic(requestId,transparent,"image/png");
  }
  return page.command("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
}
async function metrics(width,height, mobile){
  await page.command("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile});
}
function measure(){
  const map=window.auditMaps.find(item=>item.getContainer().isConnected);
  const el=map?.getContainer();
  const popup=el?.querySelector(".leaflet-popup");
  if(!popup)return null;
  const body=popup.querySelector(".leaflet-popup-content");
  const button=popup.querySelector(".leaflet-popup-close-button");
  const tip=popup.querySelector(".leaflet-popup-tip-container");
  const area=el.getBoundingClientRect();
  const inspect=popup.querySelector(".similar-subject-popup");
  const content=body.getBoundingClientRect(), end=document.createRange();
  const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
  let last;
  while(walker.nextNode())if(walker.currentNode.textContent.trim() && walker.currentNode.parentElement.getClientRects().length)last=walker.currentNode;
  end.setStart(last,Math.max(0,last.length-3));end.setEnd(last,last.length);
  const line=end.getBoundingClientRect();
  const inside = r=>r.top>=Math.max(0,area.top)+7.4&&r.bottom<=Math.min(innerHeight,area.bottom)-7.4
    &&r.left>=Math.max(0,area.left)+7.4&&r.right<=Math.min(innerWidth,area.right)-7.4;
  const bounds=[popup,button,tip].map(node=>node.getBoundingClientRect().toJSON());
  return {zoom:map.getZoom(),maxScroll:body.scrollHeight-body.clientHeight,scrolled:body.scrollTop,
    length:body.textContent.length, last:last.textContent.trim().slice(-80), fits:bounds.every(inside),
    popupClass:popup.classList.contains("analysis-map-popup"),showEnd:line.top>=content.top-1&&line.bottom<=content.bottom+1,
    overflow:[body,...body.querySelectorAll("*")].some(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+1),
    close:{x:bounds[1].x+bounds[1].width/2,y:bounds[1].y+bounds[1].height/2},
    center:{x:content.x+content.width/2,y:content.y+Math.min(content.height/2,80)},
    area:area.toJSON(),bounds,view:[innerWidth,innerHeight],documentScroll:scrollY,fixture:!!inspect,visibility:document.visibilityState};
}
const read="("+measure+")()";
const currentMap="window.auditMaps.find(item=>item.getContainer().isConnected)";
const content="("+currentMap+").getContainer().querySelector('.leaflet-popup-content')";
const zoneLabel="Audyt zoom Centrum";
const keyCodes={Tab:9,Enter:13,Escape:27,End:35,PageDown:34};
async function press(key){
  for(const type of ["keyDown","keyUp"]) await page.command("Input.dispatchKeyEvent",{type,key,code:key,
    text:type==="keyDown" && key==="Enter" ? "\r" : "",windowsVirtualKeyCode:keyCodes[key]});
}
async function settle(){await wait(260);}
async function documentZoom(baseline,ratio){
  console.log("Oczekuję zoomu Edge "+ratio*100+"%");
  await evaluate("document.title="+JSON.stringify(zoneLabel));
  await until("Math.abs(devicePixelRatio/"+baseline+"-"+ratio+")<.025 && visualViewport.scale===1",9000);
  return evaluate("({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,visualScale:visualViewport.scale,outerWidth,outerHeight})");
}
function focused(){
  let node=document.activeElement;
  while(node?.shadowRoot?.activeElement)node=node.shadowRoot.activeElement;
  return {tag:node?.localName, id:node?.id, className:node?.getAttribute("class"),
    popupBody:node?.classList.contains("leaflet-popup-content"), close:node?.classList.contains("leaflet-popup-close-button")};
}
const focusState="("+focused+")()";
async function mapIntoView(){
  await evaluate("("+currentMap+").getContainer().scrollIntoView({block:'center'}), true");
  await settle();
}
async function mount(module){
  await evaluate("location.hash="+JSON.stringify("#/"+module+(module==="rcn"||module==="dzialki"?"?ctx="+context:""))+", true");
  await until("Boolean("+currentMap+")");
  if(module==="podobne"){
    const editor="document.querySelector('[data-podobne] [data-property]')";
    await until("Boolean("+editor+")");
    await evaluate("(() => {const row="+editor+"; const field=row.querySelector('[data-field=address]'); field.value="+JSON.stringify(typed)+
      "; field.dispatchEvent(new Event('input',{bubbles:true})); row.querySelector('[data-field=form]').requestSubmit();return true;})()");
    await until("Boolean(document.querySelector('.similar-pin.subject'))");
  } else if(module==="rcn"){
    const root="("+currentMap+").getContainer().getRootNode()";
    const form="("+root+").getElementById('searchBtn')";
    await until("("+root+").getElementById('city')?.value==='Olsztyn' && "+form+" && !"+form+".disabled");
    await evaluate(form+".click(), true");
    await until("("+root+").querySelectorAll('#resultsTable tbody tr.result-row').length >= 11");
  } else {
    await until("Boolean(document.querySelector('[data-planning-layer=mpzp]'))");
    await evaluate("(() => { const setting=document.querySelector('[data-planning-layer=mpzp]'); if(!setting.checked) setting.click(); return true; })()");
  }
}
async function positivePopup(module){
  if(module==="podobne")await evaluate("document.querySelector('.similar-pin.subject').click(), true");
  if(module==="rcn")await evaluate("("+currentMap+").getContainer().querySelector('.leaflet-overlay-pane path.leaflet-interactive:last-child').dispatchEvent(new MouseEvent('click',{bubbles:true})), true");
  if(module==="dzialki") await evaluate("(() => {const map="+currentMap+";const box=map.getContainer().getBoundingClientRect();map.getContainer().dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:box.left+box.width/2,clientY:box.top+box.height/2}));return true;})()");
}
async function check(module, ratio, metrics){
  await mapIntoView();
  const mapEl="("+currentMap+").getContainer()";
  const trigger=module==="podobne"?mapEl+".querySelector('.leaflet-marker-icon')":
    module==="rcn"?mapEl+".querySelector('.leaflet-overlay-pane path.leaflet-interactive:last-child')":mapEl;
  const triggerTabIndex=await evaluate(trigger+"?.getAttribute('tabindex')");
  const rcnAction=module==="rcn" ? "([..."+mapEl+".getRootNode().querySelectorAll('[data-rcn-show-on-map]')].find(button=>button.textContent.includes('Bardzodługanazwa')))" : null;
  const activation=rcnAction && await evaluate("Boolean("+rcnAction+")") ? rcnAction : trigger;
  await evaluate(activation+"?.focus({preventScroll:true}), true");
  const startFocus=await evaluate(focusState);
  await evaluate("window.testActivation="+activation+", true");
  await press("Enter");
  const keyboardOpened=Boolean(await until(content+"?.textContent.includes('Bardzodługanazwa')",1800).catch(()=>false));
  if(!keyboardOpened)await positivePopup(module);
  await until(content+"?.textContent.includes('Bardzodługanazwa')");
  await settle();
  const initial=await evaluate(read);
  const ownFocus=await evaluate(focusState);
  try { await screenshot(module+"-"+ratio*100+"-otwarty"); } catch {}
  if(!ownFocus.popupBody)await evaluate(content+".focus({preventScroll:true}),true");
  await press("PageDown");
  await settle();
  const pageDown=await evaluate(read);
  await press("End");
  await settle();
  const end=await evaluate(read);
  try { await screenshot(module+"-"+ratio*100+"-koniec"); } catch {}
  await press("Tab");
  const tabFocus=await evaluate(focusState);
  await press(ratio===4 && tabFocus.close ? "Enter" : "Escape");
  const closed=Boolean(await until("!"+content,1500).catch(()=>false));
  const returned=await evaluate(focusState);
  const restored=await evaluate("window.testActivation && window.testActivation.getRootNode().activeElement===window.testActivation");
  return {module,ratio,metrics,triggerTabIndex,startFocus,keyboardOpened,ownFocus,tabFocus,
    initial,end,pageDown,closed,returned,restored,
    geometry:initial.fits&&!initial.overflow&&end.fits&&end.showEnd,
    keyboardScroll:pageDown.scrolled>0&&end.showEnd&&end.zoom===initial.zoom&&end.documentScroll===initial.documentScroll};
}
console.log(out);
try{
  assert.ok(await budget.reserveLaunch());
  {
    const prefs=join(out,"profile","Default");
    await mkdir(prefs,{recursive:true});
    const zoomSettings = { [host]: { last_modified: String(Date.now()*1000+11644473600000000), zoom_level: Math.log(ratio)/Math.log(1.2) } };
    await writeFile(join(prefs,"Preferences"),JSON.stringify({partition:{per_host_zoom_levels:{x:zoomSettings}}}));
  }
  child=spawn(process.argv[2],["--start-maximized","--disable-backgrounding-occluded-windows","--disable-renderer-backgrounding","--disable-background-timer-throttling",...buildBrowserLaunchArgs({headed:true,profile:join(out,"profile")})],{stdio:"ignore"});
  const {port,version}=await waitForDebugger(join(out,"profile"),child);
  browser=new CdpConnection(version.webSocketDebuggerUrl);await browser.connect();
  const targets=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  page=new CdpConnection(targets.find(x=>x.type==="page").webSocketDebuggerUrl);await page.connect();
  page.onEvent=({method,params})=>{
    if(method==="Fetch.requestPaused") void routeRequest(params).catch(error=>{
      if(!/invalid interception|invalid request|połączenie cdp/i.test(error.message)){
        errors.push(error.message);void page.command("Fetch.failRequest",{requestId:params.requestId,errorReason:"BlockedByClient"}).catch(()=>{});
      }
    });
    if(method==="Network.responseReceived"&&params.type==="Stylesheet"&&new URL(params.response.url).pathname.endsWith("/podobne.css")){
      const version=Object.entries(params.response.headers).find(([name])=>name.toLowerCase()==="etag")?.[1];
      documents.push({asset:"podobne.css",status:params.response.status,version});
    }
    if(method==="Network.responseReceived"&&params.type==="Document"&&new URL(params.response.url).origin===origin){
      const headers=Object.keys(params.response.headers).map(h=>h.toLowerCase());
      documents.push({status:params.response.status,reportOnly:headers.includes("content-security-policy-report-only"),enforcing:headers.includes("content-security-policy")});
    }
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Network.enable");
  await page.command("Fetch.enable",{patterns:[{urlPattern:"http*"}]});

  const baseline = await evaluate("devicePixelRatio");
    await page.command("Page.navigate",{url:origin+"/#/raport"});
    await until("Boolean(document.querySelector('.combined-report'))");
    await evaluate(`(async () => {
      const {loadLeaflet}=await import('/js/modules/dzialki/leaflet-loader.js');
      const L=await loadLeaflet();
      window.auditMaps=[];
      L.Map.addInitHook(function(){window.auditMaps.push(this)});
    })()`);
    const viewport=await documentZoom(baseline,ratio);
    for(const module of ["podobne","rcn","dzialki"]){
      try{
        await mount(module);
        const result=await check(module,ratio,viewport);
        reports.push(result);
        console.log(JSON.stringify({module,ratio,viewport,geometry:result.geometry,keyboardOpened:result.keyboardOpened,
          focus:result.ownFocus.popupBody,scroll:result.keyboardScroll,closed:result.closed,restored:result.restored}));
      }catch(error){errors.push([ratio,module,error.message]);await screenshot(module+"-"+ratio*100+"-blad").catch(()=>{});}
    }
  assert.ok(documents.some(d=>d.status===200&&d.reportOnly&&!d.enforcing),"Brak potwierdzenia CSP Report-Only");
  assert.deepEqual(errors,[]);
  assert.equal(reports.filter(result=>result.geometry && result.keyboardOpened && result.ownFocus.popupBody
    && result.keyboardScroll && result.tabFocus.close && result.closed && result.restored).length,3);
}finally{
  await writeFile(join(out,"wynik.json"),JSON.stringify({origin,reports,fixture,errors,documents,budget:budget.snapshot()},null,2));
  await browser?.command("Browser.close",{},2000).catch(()=>{});
  page?.close();browser?.close();if(!browser)child?.kill();
  server.close();
  await budget.close();
}
