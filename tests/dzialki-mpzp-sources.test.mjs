import test from "node:test";
import assert from "node:assert/strict";
import { communesAt, registeredMapUrl, municipalUrl, municipalPlans, nationalPointPlans } from "../app/js/modules/dzialki/mpzp-municipal.js";
import { mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { loadMpzp, buildPlanningGetMapUrl } from "../app/js/modules/dzialki/planning-services.js";

test("rysunek na granicy uwzględnia wszystkie gminy z przecinającej kafel geometrii PRG", async () => {
  const box = { xmin: 1, ymin: 2, xmax: 3, ymax: 4 };
  const ids = await communesAt(box, 3857, async address => {
    const url = new URL(address);
    assert.deepEqual(JSON.parse(url.searchParams.get("geometry")), { ...box, spatialReference: {wkid:3857} });
    return { features: ["9988771","9988762","9988771"].map(teryt => ({ attributes:{teryt} })) };
  });
  assert.deepEqual(ids, ["998877","998876"]);
  assert.equal(registeredMapUrl({endpoint: municipalUrl(ids[1]), layers:["str","pow"], crs:"EPSG:3857"},buildPlanningGetMapUrl("mpzp",[1,2,3,4]),[1,2,3,4]),
    "https://vmpzp.igeomap.pl/cgi-bin/plany/998876?service=WMS&request=GetMap&layers=str%2Cpow&styles=&format=image%2Fpng&transparent=true&version=1.1.1&width=1024&height=1024&srs=EPSG%3A3857&bbox=1%2C2%2C3%2C4");
});
test("gminny odczyt zachowuje wiele aktów, datę i odsyłacz do uchwały", () => {
  const act = '<b>tytul</b>: Plan A &amp; B<br/><b>data</b>: 2020-01-02<br/><b>dokumentUchwalajacy</b>: <a href="https://example.org/a?x=1&amp;y=2">Uchwała</a><br/>';
  const list = municipalPlans(act + "<hr/>" + act.replace("Plan A","Plan C"));
  assert.deepEqual(list.map(p=>p.tytul), ["Plan A & B","Plan C & B"]);
  assert.equal(list[0].links[0].href,"https://example.org/a?x=1&y=2");
  assert.equal(list[0].data,"2020-01-02");
  assert.throws(()=>municipalPlans("<ServiceExceptionReport/>"));
});
test("krajowy GetFeatureInfo zachowuje symbol punktu i usuwa powtórzenie z kolejnego zakresu skali", () => {
  const table = "<table><tr><th>Nazwa MPZP</th><th>Oznaczenie</th><th>opis_oznac</th></tr><tr><td>Plan A</td><td>2U</td><td>Usługi</td></tr></table>";
  const plans = nationalPointPlans(table+table);
  assert.equal(plans.length,1);
  assert.equal(plans[0].zone,"2U – Usługi");
  assert.deepEqual(nationalPointPlans("m. X: brak wyniku dla wskazanego obszaru"),[]);
  assert.throws(()=>nationalPointPlans("<html>Błąd usługi</html>"));
});
test("awaria backendu i brak ID działki nadal pozwalają odczytać gminny akt przez PRG", async () => {
  const result = await loadMpzp({lat:53,lng:17},null,{backendAvailable:false,fetchImpl:async address=>{
    const url = new URL(address);
    if(url.pathname.endsWith("/0/query"))return Response.json({features:[{attributes:{teryt:"9988772"}}]});
    if(url.hostname==="rejestr-urbanistyczny.gov.pl")return Response.json({type:"FeatureCollection",features:[]});
    if(url.hostname==="vmpzp.igeomap.pl"){
      assert.equal(url.pathname,"/cgi-bin/plany/998877");
      return new Response("<b>tytul</b>: Plan B<br/>");
    }
    assert.ok(url.pathname.includes("KrajowaIntegracjaMiejscowych"));
    return new Response("brak wyniku dla wskazanego obszaru");
  }});
  assert.equal(result.plans[0].tytul,"Plan B");
  assert.equal(result.incomplete,true);
});

test("gmina nieobecna na wspólnym serwerze planów nie oznacza awarii, choć przeglądarka nie widzi kodu 404", async () => {
  const load = exists => loadMpzp({ lat: 53, lng: 17 }, "998877_2.0001.12/3", { fetchImpl: async address => {
    const url = new URL(address);
    if (url.hostname === "vmpzp.igeomap.pl") throw new TypeError("Failed to fetch");
    if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ exists, plans: [] });
    if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
    if (url.pathname === "/eziudp/api.php") return Response.json({ data: [] });
    if (url.hostname === "rejestr-urbanistyczny.gov.pl") return Response.json({ type: "FeatureCollection", features: [] });
    return new Response("brak wyniku dla wskazanego obszaru");
  } });
  assert.deepEqual(await load(false), { plans: [], mpzp: null, incomplete: false, municipalEmpty: false });
  assert.equal((await load(null)).incomplete, true);
  assert.equal((await load(true)).incomplete, true);
});

test("odczyt INSPIRE przypisuje strefy do odpowiadających im aktów", () => {
  const rows = (headers, cells) => "<table><tr>" + headers.map(s=>"<th>"+s+"</th>").join("") +
    "</tr><tr>" + cells.map(s=>"<td>"+s+"</td>").join("") + "</tr></table>";
  const zone = rows(["Numerplanu","Numeruchwały","Identyfikatorterenu","Symbolterenu"],["8","X/8","3U","usługi"]);
  const act = n => rows(["Numerplanu","Numeruchwały","Nazwaplanu"],[n,"X/"+n,"Plan "+n]);
  const result = nationalPointPlans(zone + act("7") + act("8"));
  assert.deepEqual(result.map(p=>[p.tytul,p.zone]),[["Plan 7",""],["Plan 8","3U – usługi"]]);
});

test("punkt MPZP dostaje strefę z zarejestrowanego WMS, a poprawna pusta odpowiedź nie oznacza awarii", async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "DOMParser");
  Object.defineProperty(globalThis, "DOMParser", { configurable: true, value: class {
    parseFromString(xml) {
      assert.equal(xml, "katalog testowy");
      const layers = ["LU.ZoningElement", "LU.SpatialPlan"].map(name => ({
        localName: "Layer",
        querySelector: selector => selector === ":scope > Name" ? { textContent: name } : null,
        querySelectorAll: () => [{ textContent: "EPSG:4326" }],
      }));
      return { documentElement: { localName: "WMT_MS_Capabilities" }, querySelectorAll: () => layers };
    }
  } });
  t.after(() => descriptor ? Object.defineProperty(globalThis, "DOMParser", descriptor) : delete globalThis.DOMParser);

  const city = "https://wms.example.com/mpzp";
  const empty = '<html xmlns:esri_wms="http://www.esri.com/wms"><head></head><body>\n</body></html>';
  const row = (columns, values) => "<table><tr>" + columns.map(column => "<th>" + column + "</th>").join("")
    + "</tr><tr>" + values.map(value => "<td>" + value + "</td>").join("") + "</tr></table>";
  let answer = row(["Identyfikatorterenu", "Symbolterenu", "Numerplanu", "Numeruchwały"], ["3U", "Usługi", "9", "XX/9"])
    + row(["Nazwaplanu", "Numerplanu", "Numeruchwały", "Datauchwalenia"], ["Plan testowy", "9", "XX/9", "2020-06-18"]);
  let registeredAddress = "WMS=" + city + "?service=WMS&version=1.3.0&request=GetCapabilities";
  const calls = [];
  const load = () => loadMpzp({ lat: 53, lng: 17 }, "998877_2.0001.12/3", { fetchImpl: async address => {
    calls.push(address);
    const url = new URL(address);
    if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ exists: false, plans: [] });
    if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
    if (url.pathname === "/eziudp/api.php") return Response.json({ data: [{ teryt: "998877_2", zbior: "MPZP", uslugi: { przegladania: [registeredAddress] } }] });
    if (url.hostname === "mapy.geoportal.gov.pl") return new Response("brak wyniku dla wskazanego obszaru");
    if (url.hostname === "rejestr-urbanistyczny.gov.pl") return Response.json({ type: "FeatureCollection", features: [] });
    assert.ok(address.startsWith(city), address);
    if (url.searchParams.get("REQUEST") === "GetCapabilities") {
      assert.equal(address, "https://wms.example.com/mpzp?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetCapabilities");
      return new Response("katalog testowy");
    }
    assert.equal(address, "https://wms.example.com/mpzp?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=LU.ZoningElement%2CLU.SpatialPlan&QUERY_LAYERS=LU.ZoningElement%2CLU.SpatialPlan&SRS=EPSG%3A4326&BBOX=16.99995000%2C52.99995000%2C17.00005000%2C53.00005000&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text%2Fhtml&FEATURE_COUNT=8&FORMAT=image%2Fpng&STYLES=");
    return new Response(answer);
  } });
  const found = await load();
  assert.equal(found.plans[0].zone, "3U – Usługi");
  assert.equal(found.plans[0].uchwala, "XX/9");
  assert.equal(found.plans[0].source, "WMS gminy");
  assert.equal(found.incomplete, false);
  assert.equal(calls.some(url => url.includes("rejestr-urbanistyczny")), false);
  answer = empty;
  const missing = await load();
  assert.deepEqual(missing, { plans: [], mpzp: null, incomplete: false, municipalEmpty: true });
  registeredAddress = city;
  assert.deepEqual(await load(), missing);
  assert.equal(calls.some(url => url.includes("vmpzp.igeomap.pl")), false);
  assert.throws(() => nationalPointPlans("<html><body></body></html>"));
  const template = '<html>\n<head>\n\t<meta http-equiv="Content-Type" content="text/html; charset=UTF-8"/>\n</head>\n<body>\n</body>\n</html>';
  assert.deepEqual(nationalPointPlans(template), []);
  assert.deepEqual(municipalPlans(template), []);
  assert.throws(() => nationalPointPlans(template.replace("<body>\n", "<body>Błąd serwera")));
});


test("symbole MPZP dla punktu i działki są widoczne nad uchwałą i zachowują zakres", () => {
  const { document } = createFakeDom();
  const root = document.createElement("div");
  renderMpzp(document, root, {
    plans: [{ tytul: "Plan testowy", zone: "3U – Usługi" }, { tytul: "Ten sam teren", zone: "3U – Usługi" }],
    mpzp: { strefy: [{ etykieta: "2MN", opis: "Mieszkania" }, { etykieta: "1KD", opis: "Droga" }] },
  });
  assert.deepEqual(root.children.slice(0, 3).map(row => row.textContent), [
    "Oznaczenie w punkcie: 3U – Usługi",
    "Oznaczenie zwrócone dla działki: 2MN – Mieszkania",
    "Oznaczenie zwrócone dla działki: 1KD – Droga",
  ]);
  assert.match(root.children[3].textContent, /Plan testowy/);
  const table = "<table><tr><th>tytul</th><th>Identyfikatorterenu</th><th>Symbolterenu</th><th>NAZWA_TERENU</th></tr>"
    + "<tr><td>Plan testowy</td><td>3U</td><td>U</td><td>Teren usług</td></tr></table>";
  assert.equal(nationalPointPlans(table)[0].zone, "3U – Teren usług");
  assert.equal(root.querySelector("details"), null);
});

test("metadane gminy nie zatrzymują odczytu symbolu w popupie działki", async () => {
  const result = await loadMpzp({ lat: 53, lng: 17 }, "998877_2.0001.12/3", {
    includeDrawing: true,
    async fetchImpl(address) {
      const url = new URL(address);
      if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ plans: [{ tytul: "Plan testowy" }] });
      if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
      assert.equal(url.hostname, "mapy.geoportal.gov.pl");
      return new Response("<table><tr><th>Nazwa MPZP</th><th>Oznaczenie</th></tr><tr><td>Plan testowy</td><td>3U</td></tr></table>");
    },
  });
  assert.equal(result.plans[0].zone, "3U");
});

test("podgląd MPZP przekazuje dokładny URL WMS, a obrys i raster mają wspólny układ", () => {
  const ring = [[-0.01,-0.01],[0.01,-0.01],[0.01,0.01],[-0.01,0.01],[-0.01,-0.01]];
  const geometry = { type: "Polygon", coordinates: [ring] };
  const drawing = mpzpDrawing(geometry, { endpoint: "https://wms.example.com/mpzp", crs: "EPSG:4326",
    layers: ["app.RysunkiAktuPlanowania.MPZP", "lin"] });
  assert.equal(drawing.url, "https://wms.example.com/mpzp?service=WMS&request=GetMap&layers=app.RysunkiAktuPlanowania.MPZP&styles=&format=image%2Fpng&transparent=true&version=1.1.1&width=1240&height=840&srs=EPSG%3A4326&bbox=-0.01623809523809524%2C-0.011000000000000001%2C0.01623809523809524%2C0.011000000000000001");
  assert.match(drawing.outline, /^M119\.09 400\.91 L500\.91 400\.91 L500\.91 19\.09/);
  const local = mpzpDrawing({ type: "MultiPolygon", coordinates: [[ring], [ring]] });
  const url = new URL(local.url);
  assert.equal(url.searchParams.get("srs"), "EPSG:3857");
  assert.equal(url.searchParams.get("layers"), "raster,wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt");
  assert.equal((local.outline.match(/M/g) ?? []).length, 2);
  assert.equal(mpzpDrawing(null), null);
});


test("GeoServer zachowuje akt, a brak opisu strefy w powiecie wrocławskim pozwala otworzyć WroSIP", async () => {
  const table = '<table><tr><th>tytul</th><th>dokumentuchwalajacy</th><th>status</th><th>lacze_gml</th></tr>'
    + '<tr><td>Fikcyjny plan</td><td>Uchwała nr TR/1/2020</td><td>obowiązujący</td><td>https://example.org/plan.gml</td></tr></table>';
  const countyUrl = "https://serwis.wrosip.pl/gpservices/wroSIP_MPZP_WMS/MapServer/WMSServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=0&QUERY_LAYERS=0&SRS=EPSG%3A4326&BBOX=16.99995000%2C52.99995000%2C17.00005000%2C53.00005000&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text%2Fhtml&FEATURE_COUNT=8&FORMAT=image%2Fpng&STYLES=";
  const result = await loadMpzp({ lat: 53, lng: 17 }, "022399_2.0001.1/2", {
    includeDrawing: true,
    async fetchImpl(address) {
      const { pathname, hostname } = new URL(address);
      if (pathname === "/api/mpzp-gmina-info") return Response.json({ exists: false, plans: [] });
      if (pathname === "/api/dzinfo") return Response.json({ mpzp: null });
      if (hostname === "mapy.geoportal.gov.pl") return new Response(table);
      if (pathname === "/eziudp/api.php") return Response.json({ data: [] });
      throw new Error("Nieoczekiwane żądanie " + address);
    },
  });
  assert.equal(result.countyInfoUrl, countyUrl);
  assert.deepEqual(result.plans.map(({ tytul, uchwala, status, links }) => [tytul, uchwala, status, links]), [
    ["Fikcyjny plan", "TR/1/2020", "obowiązujący", [{ label: "GML", href: "https://example.org/plan.gml" }]],
  ]);
  const { document } = createFakeDom();
  const root = document.createElement("section");
  assert.equal(renderMpzp(document, root, result), true);
  const details = root.querySelector("details");
  assert.equal(details.querySelector("a").href, countyUrl);
  assert.equal(details.querySelector("iframe"), null);
  details.open = true;
  details.dispatch("toggle");
  details.dispatch("toggle");
  assert.equal(details.querySelectorAll("iframe").length, 1);
  assert.equal(details.querySelector("iframe").src, countyUrl);
  assert.equal(details.querySelector("iframe").getAttribute("sandbox"), "");
});
