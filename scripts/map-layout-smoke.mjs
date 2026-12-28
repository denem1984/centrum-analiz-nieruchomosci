import { runMapToolsSmoke } from "./map-tools-smoke.mjs";

const geometry = `(()=>{const panel=document.querySelector('.dzialki-controls'),map=document.querySelector('.dzialki-map'),frame=document.querySelector('.dzialki-map-frame');const p=panel.getBoundingClientRect(),m=map.getBoundingClientRect(),f=frame.getBoundingClientRect();return{scroll:panel.scrollTop,max:panel.scrollHeight-panel.clientHeight,windowY:scrollY,map:{top:m.top,left:m.left,width:m.width,height:m.height},panel:{top:p.top,left:p.left,height:p.height},frameHeight:f.height,width:innerWidth,scrollWidth:document.documentElement.scrollWidth};})()`;

export async function runMapLayoutSmoke(options) {
  const {evaluate,command,sleep,origin,context,waitForMap,setZoom,capture} = options;
  await command("Page.navigate",{url:origin+"/#/dzialki?ctx="+context}); await waitForMap(origin); await setZoom();
  const assertions=[], views=[];
  for(const [width,height] of [[1280,800],[390,844],[390,600]]) {
    await command("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<500}); await sleep(350);
    await evaluate(`(()=>{for(const el of document.querySelectorAll('.dzialki-layer-group'))el.open=true;document.querySelector('.dzialki-layout').scrollIntoView({block:'start'});document.querySelector('.dzialki-controls').scrollTop=0;})()`); await sleep(200);
    const before=await evaluate(geometry);
    const wheel=async()=>{await command("Input.dispatchMouseEvent",{type:"mouseWheel",x:before.panel.left+80,y:before.panel.top+Math.min(80,before.panel.height/2),deltaX:0,deltaY:500});await sleep(250);};
    await wheel();const after=await evaluate(geometry);
    await evaluate("(()=>{const p=document.querySelector('.dzialki-controls');p.scrollTop=p.scrollHeight;})()");await wheel();const edge=await evaluate(geometry);
    const stable=s=>Math.abs(s.windowY-before.windowY)<2&&Math.abs(s.map.top-before.map.top)<2&&Math.abs(s.map.left-before.map.left)<2;
    assertions.push({name:width+'×'+height+': panel przewija się samodzielnie, mapa pozostaje w miejscu',pass:after.scroll>before.scroll&&stable(after)});
    assertions.push({name:width+'×'+height+': koniec panelu nie przewija strony ani mapy',pass:stable(edge)});
    assertions.push({name:width+'×'+height+': mapa i panel mieszczą się w obszarze roboczym',pass:before.map.height>50&&before.panel.height>50&&before.scrollWidth<=before.width+1&&(width>=500||before.map.top<before.panel.top)});
    views.push({width,height,before,after,edge});await capture('map-layout-'+width+'-'+height+'.png');
  }
  await command("Emulation.setDeviceMetricsOverride",{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const tools=await runMapToolsSmoke(options); assertions.push(...tools.assertions);
  return{views,tools,assertions};
}
