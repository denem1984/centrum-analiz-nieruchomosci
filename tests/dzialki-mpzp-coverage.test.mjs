import test from "node:test";
import assert from "node:assert/strict";
import { GENERIC_TITLE, gisonPlans, nationalPointPlans } from "../app/js/modules/dzialki/mpzp-point-info.js";
import { citySource, gisonSource, planningCommune, relayedSource } from "../app/js/modules/dzialki/mpzp-local-sources.js";
import { municipalDrawingLayers, municipalService, pointInfoUrl } from "../app/js/modules/dzialki/mpzp-municipal.js";
import { loadMpzp } from "../app/js/modules/dzialki/planning-services.js";
import { mergeParcelPlans, parcelPlanLines } from "../app/js/modules/dzialki/mpzp-parcel.js";

const pair = (name, value) => "<TR><TH>" + name + "</TH><TD>" + value + "</TD></TR>";
const vertical = (layer, ...fields) => "<TABLE border=1><TR><TH width=25%>Layer</TH><TD>" + layer + "</TD></TR></BR>"
  + (fields.length ? "<TABLE border=1>" + fields.map(([name, value]) => pair(name, value)).join("") + "</TABLE></BR>" : "") + "</TABLE>";
const page = body => "<HEAD><TITLE> GetFeatureInfo results </TITLE></HEAD><BODY>" + body + "</BODY>";
const table = (names, values) => "<table><tr>" + names.map(name => "<th >" + name + "</th>").join("") + "</tr><tr>"
  + values.map(value => "<td>" + value + "</td>").join("") + "</tr></table>";
const short = plans => plans.map(plan => [plan.tytul, plan.uchwala, plan.zone]);

test("układ pionowy łączy nazwę planu z przeznaczeniem i pomija strefy dodatkowe", () => {
  const html = page(vertical("mpzp_meta", ["nazwa", "OBSZAR TESTOWY"], ["numer_uchwaly", "X/1/20"], ["status", "obowiazujacy"], ["uchwala", "X_1_20.pdf"])
    + vertical("dod_info_pow", ["symbol", "NULL"], ["opis", "Strefa ochrony wód"], ["uchwala", "X/1/20"])
    + vertical("mpzp", ["oznaczenie", "2RM"], ["opis", "Zabudowa zagrodowa"], ["numer_uchwaly", "X/1/20"]));
  const plans = nationalPointPlans(html);
  assert.deepEqual(short(plans), [["Miejscowy plan – OBSZAR TESTOWY", "X/1/20", "2RM – Zabudowa zagrodowa"]]);
  assert.equal(plans[0].status, "obowiązujący");
  assert.deepEqual(nationalPointPlans(page(vertical("mpzp_meta") + vertical("mpzp"))), []);
});

test("samo przeznaczenie terenu wystarcza, a projekt i plan wygasły nie udają obowiązującego", () => {
  assert.deepEqual(short(nationalPointPlans(table(["fid", "SYMBOL_TER", "OPIS_PRZEZ"], ["1", "14RN", "RN - teren rolny"]))), [[GENERIC_TITLE, undefined, "14RN – RN - teren rolny"]]);
  assert.deepEqual(nationalPointPlans(page(vertical("mpzp_meta", ["nazwa", "A"], ["numer_uchwaly", "X/1/20"], ["status", "projektowany"]))), []);
  assert.deepEqual(nationalPointPlans(table(["tytul", "obowiazujedo"], ["Plan A", "2020-01-01"])), []);
  assert.throws(() => nationalPointPlans("<ServiceExceptionReport><ServiceException>x</ServiceException></ServiceExceptionReport>"));
});

test("teren bez numeru uchwały trafia do planu tylko, gdy plan w punkcie jest jeden", () => {
  const zone = table(["Symbol", "Przezn"], ["39-U", "Usługi"]), act = n => table(["UCHW_NR", "NAZWA"], ["X/" + n, "MPZP nr " + n]);
  assert.deepEqual(short(nationalPointPlans(zone + act(1))), [["MPZP nr 1", "X/1", "39-U – Usługi"]]);
  assert.deepEqual(short(nationalPointPlans(zone + act(1) + act(2))), [["MPZP nr 1", "X/1", ""], ["MPZP nr 2", "X/2", ""], [GENERIC_TITLE, undefined, "39-U – Usługi"]]);
});

test("odpowiedzi XML Warszawy i województwa świętokrzyskiego", () => {
  const row = "<GetFeatureInfo_Result><ROWSET name=\"X\"><ROW num=\"1\"><FUN_NAZWA>usługi</FUN_NAZWA><FUN_SYMB>U</FUN_SYMB><NAZWA_PLAN>rejon A</NAZWA_PLAN><WWW>null</WWW></ROW></ROWSET></GetFeatureInfo_Result>";
  assert.deepEqual(short(nationalPointPlans(row)), [["rejon A", undefined, "U – usługi"]]);
  assert.deepEqual(nationalPointPlans("<GetFeatureInfo_Result></GetFeatureInfo_Result>"), []);
  const gml = '<FeatureCollection xmlns:gml="http://www.opengis.net/gml"><gml:featureMember><Layer Name="MPZP"><Attribute Name="Oznaczenie">X_1_20</Attribute>'
    + '<Attribute Name="Tytuł">Plan testowy</Attribute><Attribute Name="Obowiązuje od">18/07/2018</Attribute>'
    + '<Attribute Name="Link do uchwały" xlink:href="https://example.org/u.pdf">link</Attribute></Layer></gml:featureMember></FeatureCollection>';
  const [plan] = nationalPointPlans(gml);
  assert.deepEqual([plan.tytul, plan.zone, plan.obowiazujeOd, plan.links[0].href], ["Plan testowy", "", "2018-07-18", "https://example.org/u.pdf"]);
  assert.deepEqual(nationalPointPlans('<FeatureCollection xmlns="http://www.intergraph.com/geomedia/gml" />'), []);
});

test("gison: zasięg w stopniach pochodzi z katalogu serwera, a studium nie jest planem", async () => {
  const layer = box => "<Layer><Name>mpzp</Name></Layer><Layer queryable=\"1\"><Name>app.AktPlanowaniaPrzestrzennego.MPZP</Name><BoundingBox SRS=\"EPSG:2180\" minx=\"0\" miny=\"0\" " + box + " /></Layer>";
  const endpoint = "https://rastry.gison.pl/wms/test", source = gisonSource(endpoint, layer('maxx="24.09" maxy="54.77"'));
  assert.deepEqual(source.layers, []);
  assert.throws(() => gisonSource(endpoint, layer('maxx="860000" maxy="770000"')));
  const url = new URL(pointInfoUrl(endpoint, source.infoLayers.join(), { lat: 53, lng: 17 }, { srs: source.crs }));
  assert.equal(url.searchParams.get("SRS"), "EPSG:2180");
  assert.equal(url.searchParams.get("BBOX"), "16.99995000,52.99995000,17.00005000,53.00005000");
  const act = type => '<body><span><b>NAZWA: </b>Plan testowy</br></br></span><b>Typ:</b> ' + type + ' </br><b>Numer uchwały:</b> X/1/20 </br><b>Data uchwalenia:</b> 2020/12/17 </br>'
    + '<b>Uchwała:</b> <a href="https://example.org/u.pdf">link</a></br>...........</br></body>';
  const [plan] = gisonPlans(act("MPZP"));
  assert.deepEqual([plan.tytul, plan.uchwala, plan.data, plan.links[0].href], ["Plan testowy", "X/1/20", "2020-12-17", "https://example.org/u.pdf"]);
  assert.deepEqual(gisonPlans(act("SUIKZP")), []);
  assert.deepEqual(gisonPlans(act("POG")), []);
  assert.throws(() => gisonPlans(act("NIEZNANY")));
  assert.deepEqual(gisonPlans(""), []);
});

test("adres http ze spisu jest zamieniany na https, a wspólny serwer vmpzp nie jest pytany bez potrzeby", async () => {
  const calls = [];
  const registry = address => async url => {
    calls.push(url);
    if (url.includes("/eziudp/")) return { data: [{ teryt: "998877_2", zbior: "MPZP", uslugi: { przegladania: [address] } }] };
    throw Object.assign(new Error("404"), { status: 404 });
  };
  assert.equal(await municipalService("998877", registry("http://wms.example.com/mpzp")), null);
  assert.ok(calls[1].startsWith("https://wms.example.com/mpzp?"));
  assert.equal(calls.length, 2);
  calls.length = 0;
  const relayed = await municipalService("998877", registry("https://voxly.pl/geoserver/voxly_app_9988772/wms"));
  assert.ok(relayed.endpoint.endsWith("/api/mpzp-map?source=998877"));
  assert.equal(calls.length, 1);
  assert.equal(relayedSource("998877", "https://wms.example.com/mpzp"), null);
});

test("kod jednostki ewidencyjnej wielkiego miasta prowadzi do planów całego miasta", async () => {
  assert.deepEqual(["146518", "126105", "106102", "306404", "026401", "998877", undefined].map(planningCommune), ["146501", "126101", "106101", "306401", "026401", "998877", undefined]);
  assert.equal(citySource("146501").infoFormat, "text/xml");
  const calls = [];
  const result = await loadMpzp({ lat: 52.2, lng: 21 }, "146518_8.0001.12/3", { includeDrawing: true, fetchImpl: async address => {
    calls.push(address);
    const url = new URL(address);
    if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ exists: null, plans: [], error: "przerwa" });
    if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
    if (url.hostname === "mapy.geoportal.gov.pl") return new Response("brak wyniku dla wskazanego obszaru");
    assert.equal(url.hostname, "wms.um.warszawa.pl");
    return new Response("<GetFeatureInfo_Result><ROW><FUN_SYMB>U</FUN_SYMB><FUN_NAZWA>usługi</FUN_NAZWA><NAZWA_PLAN>rejon A</NAZWA_PLAN></ROW></GetFeatureInfo_Result>");
  } });
  assert.deepEqual([result.plans[0].zone, result.plans[0].source, result.incomplete], ["U – usługi", "WMS gminy", false]);
  assert.equal(result.drawingSource.endpoint, "https://wms.um.warszawa.pl/serwis");
  assert.ok(calls[0].includes("teryt=146501"));
});

test("ten sam plan podany przy terenie i przy granicy jest wypisany raz", () => {
  const zone = table(["Symbol", "Przeznaczenie", "Uchwala", "Nazwa"], ["KD.L", "droga", "X/1/20", "OSIEDLE A"]);
  const edge = table(["nazwa_planu", "Uchwala", "Data uchwalenia"], ["OSIEDLE A", "X/1/20", "2020-01-02"]);
  const other = table(["nazwa_planu", "Uchwala"], ["OSIEDLE B", "X/2/20"]);
  const plans = nationalPointPlans(zone + edge + other);
  assert.deepEqual(short(plans), [["Miejscowy plan – OSIEDLE A", "X/1/20", "KD.L – droga"], ["OSIEDLE B", "X/2/20", ""]]);
  assert.equal(plans[0].data, "2020-01-02");
});

const KATOWICE = { zone: ["PLAN_ID", "OZNACZENIE_TERENU", "OPIS_PRZEZN", "DATA_WEJSCIA"],
  act: ["PLAN_ID", "NAZWA_PLANU", "NAZWA_SKROCONA_PLANU", "NUMER_UCHWALY", "DATA_UCHWALENIA", "DATA_WEJSCIA", "DATA_WYGASNIECIA_PLANU", "LINK_DO_PLANU", "NR_REJESTRU", "DATY_WYGASNIECIA_CZESCI_PLANU"] };
const kZone = (...values) => table(KATOWICE.zone, values), kAct = (...values) => table(KATOWICE.act, values);

test("Katowice: teren trafia do swojego planu, a plan zastąpiony w punkcie znika", () => {
  const old = kAct("1", "Uchwała nr I/1/00", "Plan dawny", "I/1/00", "2000-01-01", "2000-02-01", "2020-01-01", "http://bip.example.org/strona.aspx?id=1", "38", "97: 2009-01-10\n180: 2021-02-25;26/11/27");
  const current = kAct("2", "Uchwała nr II/2/08", "miejscowy planu dla osiedla", "II/2/08", "2008-10-27", "2009-01-10", "Null", "http://bip.example.org/Lists/Attachments/7/plan.pdf", "97", "Null");
  const zones = kZone("2", "2KDZ", "2KDZ - droga", "2009-01-10") + kZone("1", "19KDZ", "19KDZ - droga dawna", "2000-02-01");
  const [plan, ...more] = nationalPointPlans(zones + old + current);
  assert.equal(more.length, 0);
  assert.deepEqual([plan.tytul, plan.uchwala, plan.zone, plan.data, plan.obowiazujeOd], ["Miejscowy plan dla osiedla", "II/2/08", "2KDZ – droga", "2008-10-27", "2009-01-10"]);
  assert.deepEqual(plan.links, [{ label: "Dokument planu", href: "https://bip.example.org/Lists/Attachments/7/plan.pdf" }]);
  const [alone] = nationalPointPlans(kZone("1", "19KDZ", "19KDZ - droga dawna", "2000-02-01") + old);
  assert.deepEqual([alone.tytul, alone.zone, alone.links], ["Plan dawny", "19KDZ – droga dawna", []], "data wygaśnięcia fragmentów nie usuwa pozostałej części planu");
  const future = kAct("3", "Plan przyszły", "<Skrót>", "III/3/98", "2098-01-01", "2099-01-01", "Null", "Null", "180", "Null");
  assert.deepEqual(short(nationalPointPlans(old + future)), [["Plan dawny", "I/1/00", ""], ["Plan przyszły", "III/3/98", ""]], "następca jeszcze nie obowiązuje");
});

test("Katowice są czytane przed usługą krajową, a po awarii miasta wraca dotychczasowa kolejność", async () => {
  const run = async (city, options) => {
    const calls = [];
    const result = await loadMpzp({ lat: 50.2, lng: 19 }, "246901_1.0001.AR_1.2", { includeDrawing: true, ...options, fetchImpl: async address => {
      const url = new URL(address);
      calls.push(url.searchParams.get("source") ?? url.pathname);
      if (url.searchParams.get("source") === "katowice") return city();
      if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ exists: false, plans: [] });
      if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
      if (url.hostname === "mapy.geoportal.gov.pl") return new Response(table(["SYMBOL_TER", "OPIS_PRZEZ"], ["U", "usługi"]));
      return new Response("<wfs:FeatureCollection numberMatched='0'></wfs:FeatureCollection>");
    } });
    return { result, calls };
  };
  const found = await run(() => new Response(kZone("1", "3U", "3U - usługi", "2020-01-01") + kAct("1", "Plan A", "Plan A", "I/1/20", "2020-01-01", "2020-02-01", "Null", "Null", "5", "Null")));
  assert.deepEqual(short(found.result.plans), [["Plan A", "I/1/20", "3U – usługi"]]);
  assert.deepEqual([found.result.incomplete, found.result.drawingSource, found.calls.sort()], [false, undefined, ["/api/dzinfo", "katowice"]]);
  const empty = await run(() => new Response('<html xmlns:esri_wms="http://www.esri.com/wms"><body></body></html>'), { askRegister: false });
  assert.deepEqual([empty.result.plans, empty.result.incomplete, empty.result.municipalEmpty], [[], false, true]);
  const failed = await run(() => new Response("przerwa", { status: 502 }));
  assert.deepEqual([failed.result.plans[0].zone, failed.result.incomplete, failed.calls.filter(call => call === "katowice").length > 0], ["U – usługi", false, true]);
});

// Katalog WMS z warstwami podanymi jako [nazwa, opis, układ].
const catalogue = layers => class {
  parseFromString() {
    return { documentElement: { localName: "WMT_MS_Capabilities" }, querySelectorAll: () => layers.map(([name, title, crs]) => ({ localName: "Layer",
      querySelector: selector => ({ ":scope > Name": name && { textContent: name }, ":scope > Title": { textContent: title } })[selector] ?? null,
      querySelectorAll: () => [{ textContent: crs }] })) };
  }
};

test("warstwy Bielska-Białej i Gdyni są rozpoznawane po opisie, a pusty katalog nie oznacza gminy bez planów", () => {
  assert.deepEqual(municipalDrawingLayers("", catalogue([["jednostki010130_id_7", "Obowiązujące jednostki planów 01_01_30", "EPSG:3857"],
    ["akt_id_9", "AktPlanowaniaPrzestrzennego_Zbiór APP od 01_01_2030", "EPSG:3857"], ["dok_id_9", "DokumentFormalny_Zbiór APP od 01_01_2030_1", "EPSG:3857"]])),
  { crs: "EPSG:3857", layers: ["jednostki010130_id_7"], infoLayers: ["jednostki010130_id_7", "akt_id_9"], count: 30 });
  assert.deepEqual(municipalDrawingLayers("", catalogue([[null, "MPZP", "EPSG:2180"], ["0", "RysunkiAktowPlanowaniaPrzestrzennegoMPZP", "EPSG:4326"], ["1", "AktPlanowaniaPrzestrzennego.MPZP", "EPSG:4326"]])),
    { crs: "EPSG:4326", layers: ["0"], infoLayers: ["1"], count: 30 });
  assert.deepEqual(municipalDrawingLayers("", catalogue([["APP_Akt", "APP.AktPlanowaniaPrzestrzennego.MPZP", "EPSG:4326"], ["APP_Rys", "APP.RysunkiAktuPlanowania.MPZP", "EPSG:4326"], ["APP_S", "APP.AktPlanowaniaPrzestrzennego.SUIKZP", "EPSG:4326"]])),
    { crs: "EPSG:4326", layers: ["APP_Rys"], infoLayers: ["APP_Akt"], count: 30 });
  assert.deepEqual(municipalDrawingLayers("", catalogue([["Plany_miejscowe", "Plany_miejscowe", "EPSG:4326"], ["Przeznaczenie_terenow", "Przeznaczenie_terenow", "EPSG:4326"]])).infoLayers, ["Przeznaczenie_terenow", "Plany_miejscowe"]);
  assert.equal(municipalDrawingLayers("", catalogue([["drogi", "Drogi", "EPSG:3857"]])), null);
  assert.throws(() => municipalDrawingLayers("", catalogue([[null, "MapProxy", "EPSG:3857"]])));
});

test("serwer ArcGIS z rysunkami planów jest pytany w układzie mapy i przed usługą krajową", async t => {
  const before = globalThis.DOMParser;
  t.after(() => { globalThis.DOMParser = before; });
  globalThis.DOMParser = catalogue([["app.RysunkiAktuPlanowania.MPZP", "app.RysunkiAktuPlanowania.MPZP", "EPSG:4326 EPSG:2180"], ["app.AktPlanowaniaPrzestrzennego.MPZP", "app.AktPlanowaniaPrzestrzennego.MPZP", "EPSG:4326 EPSG:2180"]]);
  const read = endpoint => municipalService("998877", async (url, format) => format === "json" ? { data: [{ teryt: "998877_2", zbior: "MPZP", uslugi: { przegladania: [endpoint] } }] } : "<xml/>");
  const own = await read("https://gis.example.pl/server/services/Plany/MapServer/WMSServer");
  assert.deepEqual([own.crs, own.ownDrawing, own.layers], ["EPSG:3857", true, ["app.RysunkiAktuPlanowania.MPZP"]]);
  const other = await read("https://wms.example.pl/plany");
  assert.deepEqual([other.crs, other.ownDrawing], ["EPSG:4326", undefined]);
});

const bTerrain = (lp, symbol, use, state = "OBOWIĄZUJE") => table(["fid", "NAZWA_JEDN", "LP", "UWAGI", "STAN", "LINK"], ["jednostki.1", symbol, lp, use, state, "https://example.org/plan-" + parseInt(lp, 10)]);
const bAct = (id, title, from, to = "") => table(["fid", "lokalnyId", "tytul", "obowiazujeOd", "obowiazujeDo", "data"], ["aktplanowaniaprzestrzennego_id_9.1", id, title, from, to, "[Ljava.lang.String;@1"]);

test("Bielsko-Biała: teren trafia do planu o swoim numerze, a dawna wersja i plan bez daty odpadają", () => {
  const plans = nationalPointPlans(bTerrain("51, 190", "P,U-02", "TEREN  PRZEMYSŁU, USŁUG") + bAct("051_G_2", "Plan A", "2020-01-02") + bAct("051_G_1", "Plan A", "2010-01-02", "2020-01-01")
    + bAct("303_G_3", "Zmiana planu", "2021-01-02") + bAct("290_G_1", "Plan w przygotowaniu", ""));
  assert.deepEqual(short(plans), [["Plan A", undefined, "P,U-02 – teren przemysłu, usług"], ["Zmiana planu", undefined, ""]]);
  assert.deepEqual([plans[0].status, plans[0].obowiazujeOd, plans[0].data, plans[0].links], ["obowiązujący", "2020-01-02", undefined, [{ label: "Dokument planu", href: "https://example.org/plan-51" }]]);
  assert.deepEqual(nationalPointPlans(bAct("290_G_1", "Plan w przygotowaniu", "")), []);
  assert.deepEqual(short(nationalPointPlans(bTerrain("7", "MN-1", "-"))), [[GENERIC_TITLE, undefined, "MN-1"]]);
  assert.deepEqual(nationalPointPlans(bTerrain("7", "MN-1", "-", "NIE OBOWIĄZUJE")), []);
});

test("Gdynia: numer i data uchwały pochodzą z końca tytułu", () => {
  const act = title => nationalPointPlans(table(["STATUS", "tytul", "obowiazujeOd"], ["prawnie wiążący lub realizowany", title, "02.06.2011"]))[0];
  const plan = act("Miejscowy plan części Śródmieścia w Gdyni, rejon ulic A i B uchwalony uchwałą nr VI/92/11 Rady Miasta Gdyni z dnia 3 marca 2011 r.");
  assert.deepEqual([plan.tytul, plan.uchwala, plan.data, plan.obowiazujeOd], ["Miejscowy plan części Śródmieścia w Gdyni, rejon ulic A i B", "VI/92/11", "2011-03-03", "2011-06-02"]);
  const changed = "Plan uchwalony uchwałą nr I/1/11 Rady Miasta z dnia 3 marca 2011 r. ze zmianami";
  assert.deepEqual([act(changed).tytul, act(changed).uchwala], [changed, undefined]);
});

test("błąd usługi krajowej nie czyni wyniku niepełnym, gdy odpowiedział serwer gminy", async () => {
  const run = city => loadMpzp({ lat: 54.4, lng: 18.6 }, "226101_1.0001.1/2", { fetchImpl: async address => {
    const url = new URL(address);
    if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ exists: false, plans: [] });
    if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
    if (url.hostname === "mapy.geoportal.gov.pl") return new Response("brak serwisu dla wskazanego obszaru");
    if (url.hostname === "rejestr-urbanistyczny.gov.pl") return Response.json({ type: "FeatureCollection", features: [] });
    return city();
  } });
  const answered = await run(() => new Response('<html xmlns:esri_wms="http://www.esri.com/wms"><body></body></html>'));
  assert.deepEqual([answered.plans, answered.incomplete, answered.municipalEmpty], [[], false, true]);
  assert.equal((await run(() => new Response("przerwa", { status: 404 }))).incomplete, true);
});

test("data obowiązywania podana przez miasto zastępuje datę wersji danych z Rejestru", () => {
  const areas = { rest: 0, plans: [{ tytul: "Plan A", status: "prawnie wiążący", wersjaOd: "2020-01-02", udzial: 1, atPoint: true }] };
  const [line] = parcelPlanLines(mergeParcelPlans([{ tytul: "Plan A", zone: "1MN", obowiazujeOd: "2020-01-02" }], areas));
  assert.match(line, /obowiązuje od 2020-01-02/);
  assert.doesNotMatch(line, /wersja danych/);
});
test("Świdnica: obowiązuje bieżące oznaczenie terenu, a dawna wersja odpada", () => {
  const terrain = (plan, symbol, until = "") => table(["fid", "nr_uchwala", "sym_teren", "ozn_teren", "ozn_raster", "data_uchwalenie", "status", "wersja_do"], ["t.1", plan, "MW", symbol.replace("-", ""), symbol, "2010 Jun 16 00:00:00", until ? "4" : "3", until]);
  const act = table(["fid", "nazwa_pelna_plan", "nr_uchwala", "data_uchwalenie", "data_wejscie", "status", "wersja_do"], ["p.1", "Plan testowy", "X/1/10", "2010 Jun 16 00:00:00", "2010 Sep 4 00:00:00", "3", ""]);
  const [plan, ...more] = nationalPointPlans(terrain("I/1/05", "MN-6", "2019 Oct 30 00:00:00") + terrain("X/1/10", "MW-7") + act);
  assert.equal(more.length, 0);
  assert.deepEqual([plan.tytul, plan.uchwala, plan.zone, plan.data, plan.obowiazujeOd], ["Plan testowy", "X/1/10", "MW-7", "2010-06-16", "2010-09-04"]);
});

test("Rzeszów: plan ma pełną nazwę, daty i opis terenu", () => {
  const read = title => nationalPointPlans(page(vertical("mpzp_przeznaczenie_a1", ["SYMBOL", "MN.1"], ["OPIS", "Teren zabudowy jednorodzinnej"], ["UCHWALA", "XI/2/2011"], ["WAZNE_DO", "NULL"])
    + vertical("mpzp_granice_b2", ["Z_DNIA", "2011-05-31"], ["UCHWALA", "XI/2/2011"], ["NAZWA", "MIASTA RZESZOWA"], ["NAZWA2", title], ["D_WEJSCIA", "2011-07-29"], ["STATUS", "NULL"])))[0];
  const plan = read("w sprawie uchwalenia Miejscowego Planu Zagospodarowania Przestrzennego Nr 1/2/2006 – Północ w Rzeszowie");
  assert.deepEqual([plan.tytul, plan.uchwala, plan.zone, plan.data, plan.obowiazujeOd],
    ["Miejscowy plan zagospodarowania przestrzennego Nr 1/2/2006 – Północ w Rzeszowie", "XI/2/2011", "MN.1 – Teren zabudowy jednorodzinnej", "2011-05-31", "2011-07-29"]);
  assert.equal(read("w sprawie uchwalenia zmiany Nr 3/1/2015 Miejscowego Planu Zagospodarowania Przestrzennego Nr 8/13/2004").tytul, "Zmiana Nr 3/1/2015 miejscowego planu zagospodarowania przestrzennego Nr 8/13/2004");
});

test("Częstochowa: nazwa i numer pochodzą z uchwały o planie, a tekst jednolity nie jest drugim planem", () => {
  const act = (...fields) => "<table>" + fields.map(([name, value]) => "<tr><td>" + name + ": </td><td>" + value + "</td></tr>").join("") + "</table>";
  const file = n => '<a href="https://bip.example.org/' + n + '" target="_blank">Uchwała</a>';
  const html = body => '<?xml version="1.0" encoding="utf-8"?>\n<html><body>' + body + "</body></html>";
  const base = act(["tytul", "Uchwała nr 1.X.2010 w sprawie przystąpienia do sporządzenia planu"], ["obowiazujeod", "2011-11-17"], ["data", "2011-01-03"],
    ["Tytuł uchwały", "Uchwała nr 159/XI/2011 Rady Miasta z dnia 5 sierpnia 2011 r. w sprawie miejscowego planu zagospodarowania przestrzennego obejmującego teren A."], ["Tekst uchwały", file(159)]);
  const unified = act(["tytul", "Obwieszczenie"], ["tytulalternatywny", "Tekst jednolity uchwały nr 159/XI/2011"], ["obowiazujeod", "2025-11-28"],
    ["Tytuł uchwały", "Uchwała nr 285.XXVI.2025 Rady Miasta z dnia 20 listopada 2025 r. w sprawie ogłoszenia tekstu jednolitego uchwały w sprawie miejscowego planu zagospodarowania przestrzennego obejmującego teren A"], ["Tekst uchwały", file(285)]);
  const name = "Miejscowy plan zagospodarowania przestrzennego obejmujący teren A";
  const [plan, ...more] = nationalPointPlans(html(base + unified));
  assert.equal(more.length, 0);
  assert.deepEqual([plan.tytul, plan.uchwala, plan.data, plan.obowiazujeOd], [name, "159/XI/2011", "2011-08-05", "2011-11-17"]);
  assert.deepEqual(plan.links, [{ label: "Uchwała", href: "https://bip.example.org/159" }, { label: "Tekst jednolity", href: "https://bip.example.org/285" }]);
  const [alone] = nationalPointPlans(html(unified));
  assert.deepEqual([alone.tytul, alone.uchwala, alone.data, alone.obowiazujeOd, alone.links.length], [name, "159/XI/2011", undefined, undefined, 1]);
  assert.equal(nationalPointPlans(html(act(["Tytuł uchwały", "Uchwała Nr 981.LXXV.2023 Rady Miasta z dnia 16 lutego 2023 r. w sprawie: zmiany miejscowego planu A"], ["Tekst uchwały", file(981)])))[0].uchwala, "981.LXXV.2023");
  const [typo] = nationalPointPlans(html(act(["obowiazujeod", "2015-09-24"], ["data", "2015-12-10"], ["Tytuł uchwały", "Uchwała Nr 515.XXXVII.2020 Rady Miasta z dnia 17 grudnia 20120 r. w sprawie miejscowego planu A"])));
  assert.deepEqual([typo.uchwala, typo.data, typo.obowiazujeOd], ["515.XXXVII.2020", undefined, undefined]);
  assert.deepEqual(nationalPointPlans(html(act(["tytul", "Plan w opracowaniu"], ["Tytuł uchwały", ""]))), []);
  assert.deepEqual(nationalPointPlans('<?xml version="1.0" encoding="utf-8"?>\n<html><body/></html>'), []);
});

const sTerrain = (number, name, symbol = "1 MN") => table(["fid", "NR_UCHW", "NAZWA", "UCHWALA", "SYMBOL", "PRZEZNACZ", "NR_UCHW_D"], ["t.1", number, name, "mpzp/2021_1_uchwala.pdf", symbol, "teren zabudowy", "x"]);
const sExtent = (number, name, date = "2021.07.15") => table(["fid", "DATA", "NAZWA", "NR_UCHW", "NR_UCHW_D", "TYP_OPRAC", "UCHWALA"], ["z.1", date, name, number, "x", "", "mpzp/2021_1_uchwala_Z.pdf"]);

test("Sosnowiec: teren i zasięg tego samego planu dają jeden wpis ze zmianami i datą uchwały", () => {
  const plans = nationalPointPlans(sTerrain("76/XLIV/2021", "m.p.z.p. miasta dla obszaru Północ") + sExtent("76/XLV/2021", "m.p.z.p. dla obszaru PĂłĹ‚noc  wraz ze zmianÄ… U. 369/XXIII/2026 w zakresie par. 9 wraz ze zmianÄ… U. 480/XXXI/2026"));
  assert.deepEqual(short(plans), [["m.p.z.p. miasta dla obszaru Północ", "76/XLV/2021", "1 MN – teren zabudowy"]]);
  assert.equal(plans[0].data, "2021-07-15");
  assert.deepEqual(plans[0].zmiany, [{ nazwa: "Zmieniony przez", akty: [{ nr: "369/XXIII/2026" }, { nr: "480/XXXI/2026" }] }]);
});

test("punkt na granicy dwóch terenów pokazuje jeden plan z oboma oznaczeniami", () => {
  const plans = nationalPointPlans(sTerrain("76/XLV/2021", "Plan A", "1 MN") + sTerrain("76/XLV/2021", "Plan A", "2 MN") + sExtent("76/XLV/2021", "Plan A") + sTerrain("81/XLV/2021", "Plan B", "3 MN"));
  assert.deepEqual(short(plans), [["Plan A", "76/XLV/2021", "1 MN – teren zabudowy; 2 MN – teren zabudowy"], ["Plan B", "81/XLV/2021", "3 MN – teren zabudowy"]]);
});

test("Sosnowiec: plan i jego zmiana to osobne akty, a źle zakodowane litery są odtwarzane", () => {
  const plans = nationalPointPlans(sTerrain("82/LIX/2018", "Plan A") + sExtent("81/XLIX/2021", "zmiana m.p.z.p. dla obszaru \"BĂłr WschĂłd\" – Ĺšrodula, poĹ‚oĹĽona czÄ™Ĺ›Ä‡ ZACHĂ“D wraz"));
  assert.deepEqual(plans.map(plan => [plan.tytul, plan.uchwala, plan.zmiany]), [["Plan A", "82/LIX/2018", undefined], ["zmiana m.p.z.p. dla obszaru \"Bór Wschód\" – Środula, położona część ZACHÓD", "81/XLIX/2021", undefined]]);
  assert.equal(nationalPointPlans(sTerrain("7/X/2005", "m.p.z.p. dla poďż˝udniowej części") + sExtent("7/X/2005", "m.p.z.p. dla poĹ‚udniowej czÄ™Ĺ›ci"))[0].tytul, "m.p.z.p. dla południowej części");
  assert.equal(nationalPointPlans(sExtent("9/X/2021", "m.p.z.p. dla POGOĹ?"))[0].tytul, "m.p.z.p. dla POGOĹ?");
});

// Usługa krajowa milczy, dopóki zapytanie nie zostanie przerwane albo nie minie „answer” milisekund.
const quietNational = async ({ answer, city, parcel = "146501_8.0001.1" }) => {
  const calls = [];
  let aborted = false;
  const keepAlive = setTimeout(() => {}, 5000);
  const result = await loadMpzp({ lat: 52.2, lng: 21 }, parcel, { includeDrawing: true, nationalPatience: 10, timeout: 300, fetchImpl: async (address, { signal }) => {
    const url = new URL(address);
    calls.push(url.searchParams.get("source") ?? url.hostname);
    if (url.pathname === "/api/mpzp-gmina-info") return Response.json({ exists: false, plans: [] });
    if (url.pathname === "/api/dzinfo") return Response.json({ mpzp: null });
    if (url.hostname === "mapy.geoportal.gov.pl") return new Promise((resolve, reject) => {
      if (answer) setTimeout(() => resolve(new Response(table(["SYMBOL_TER", "OPIS_PRZEZ"], ["U", "usługi krajowe"]))), answer);
      signal.addEventListener("abort", () => { aborted = true; reject(signal.reason); });
    });
    if (url.hostname === "wms.um.warszawa.pl" || url.searchParams.get("source") === "sosnowiec") return city(signal);
    return Response.json({ type: "FeatureCollection", features: [] });
  } });
  clearTimeout(keepAlive);
  return { result, calls, aborted };
};
const warsaw = (...rows) => new Response("<GetFeatureInfo_Result>" + rows.map(row => "<ROW>" + row + "</ROW>").join("") + "</GetFeatureInfo_Result>");

test("milcząca usługa krajowa nie wstrzymuje planu z serwera gminy", async () => {
  const { result, aborted } = await quietNational({ city: () => warsaw("<FUN_SYMB>U</FUN_SYMB><FUN_NAZWA>usługi</FUN_NAZWA>") });
  assert.deepEqual([result.plans.length, result.plans[0].source, result.incomplete, aborted], [1, "WMS gminy", false, true]);
});

test("gdy gmina nie zna planu, spóźniona odpowiedź krajowa nadal się liczy, a jej brak po awarii gminy daje wynik niepełny", async () => {
  const late = await quietNational({ answer: 60, city: () => warsaw() });
  assert.deepEqual([late.result.plans[0].zone, late.result.incomplete], ["U – usługi krajowe", false]);
  const none = await quietNational({ city: () => new Response("", { status: 502 }) });
  assert.deepEqual([none.result.plans, none.result.incomplete], [[], true]);
  const empty = await quietNational({ city: () => warsaw() });
  assert.deepEqual([empty.result.plans, empty.result.incomplete], [[], false]);
});

test("milczenie obu serwerów kończy się po wspólnym limicie wynikiem niepełnym", async () => {
  const start = Date.now();
  const { result } = await quietNational({ city: signal => new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))) });
  assert.deepEqual([result.plans, result.incomplete], [[], true]);
  assert.ok(Date.now() - start < 550, "limity się nie sumują");
});

test("Sosnowiec jest czytany od razu z serwera miasta", async () => {
  const { result, calls } = await quietNational({ parcel: "247501_1.0010.2489", city: () => new Response(sTerrain("76/XLV/2021", "Plan A") + sExtent("76/XLV/2021", "Plan A")) });
  assert.deepEqual([short(result.plans), result.plans[0].source, result.drawingSource?.layers], [[["Plan A", "76/XLV/2021", "1 MN – teren zabudowy"]], "WMS gminy", ["mpzp"]]);
  assert.ok(!calls.includes("mapy.geoportal.gov.pl"));
});
