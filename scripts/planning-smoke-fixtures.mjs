import { deflateSync } from "node:zlib";

const images = new Map();
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type), length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}
function png(width, height, transparent = false) {
  const key = width + "x" + height + ":" + transparent;
  if (images.has(key)) return images.get(key);
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * (1 + width * 4) + 1 + x * 4;
    const grid = x % 64 === 0 || y % 64 === 0;
    rows[i] = grid ? 95 : 220; rows[i + 1] = grid ? 140 : 238; rows[i + 2] = grid ? 135 : 230;
    rows[i + 3] = transparent ? 0 : 255;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const image = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
  images.set(key, image);
  return image;
}

export function planningSmokeFixture(raw, { planningReview = false, transparentKiut = false } = {}) {
  const url = new URL(raw), params = url.searchParams;
  const request = (params.get("request") ?? params.get("REQUEST") ?? "").toLowerCase();
  const result = (type, body) => ({ responseCode: 200, responseHeaders: [
    { name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "*" },
  ], body: Buffer.from(body).toString("base64") });
  const json = (body) => result("application/json", JSON.stringify(body));
  const id = "998877_2.0001.12/3";
  if (url.hostname === "uldk.gugik.gov.pl" && request === "getparcelbyid") {
    return result("text/plain", "0\n" + id + "|998877_2|12/3|Fikcyjny powiat|Łąki Żółte|Śródmieście|POLYGON((16.7375 53.1498,16.7395 53.1498,16.7395 53.1518,16.7375 53.1518,16.7375 53.1498))");
  }
  if (request === "getmap" && params.get("FORMAT") === "image/svg+xml") return result("image/svg+xml", '<svg viewBox="0 0 2000 2000"><rect x="0" y="0" width="2000" height="2000" style="fill:rgb(85%,70%,45%);"/></svg>');
  if (request === "getmap" || request === "getlegendgraphic" || /\.(png|jpg)$/.test(url.pathname) || url.hostname.includes("arcgisonline")) {
    const width = Number(params.get("width") ?? params.get("WIDTH")) || 256;
    const height = Number(params.get("height") ?? params.get("HEIGHT")) || 256;
    const transparent = (planningReview && url.pathname.includes("KrajowaIntegracjaEwidencjiGruntow"))
      || (transparentKiut && url.pathname.endsWith("/KrajowaIntegracjaUzbrojeniaTerenu"));
    return result("image/png", png(Math.min(1200, width), Math.min(1200, height), transparent));
  }
  if (url.pathname === "/api/wfs" || url.pathname === "/api/ownership-national") return json({ type: "FeatureCollection", features: [{ type: "Feature", properties: { id_dzialki: id, GRUPA_REJESTROWA:"7" }, geometry: {
    type: "Polygon", coordinates: [[[16.7375,53.1498],[16.7395,53.1498],[16.7395,53.1518],[16.7375,53.1518],[16.7375,53.1498]]],
  } }] });
  if (url.pathname.includes("FeatureServer")) return json({ features: [{ attributes: { teryt: "9988", nazwa: "Fikcyjny powiat" } }] });
  if (url.pathname.includes("KrajowaIntegracjaEwidencjiGruntow")) return result("text/xml", `<FeatureInfoResponse><Attribute Name="Identyfikator działki">${id}</Attribute><Attribute Name="Pole pow. w ewidencji gruntów">0,1234 ha</Attribute><Attribute Name="Grupa rejestrowa">7</Attribute><Attribute Name="Oznaczenie użytku">B</Attribute></FeatureInfoResponse>`);
  if (url.pathname === "/api/mpzp-gmina-info") return json({ exists: !planningReview, plans: planningReview ? [] : [{ tytul: "Fikcyjny plan testowy", status: "Test", links: [{ label: "Fikcyjna uchwała", href: "https://example.org/plan" }] }] });
  if (url.pathname.endsWith("/wms-pog/ows") && request === "getfeatureinfo") {
    const status = params.get("LAYERS")?.split(",")[0].split(".").at(-1);
    const zone = status === "WTrakciePrzyjmowania" ? "77SU" : status === "WOpracowaniu" ? "3SJ" : "17SW";
    return json({ type: "FeatureCollection", features: [
      { properties: { Tytuł: "Fikcyjny plan ogólny", ...status === "WTrakciePrzyjmowania" && {
        "Data uchwały": "2026-10-15", "Data wejścia w życie": "2026-12-20",
      } } },
      { properties: { Oznaczenie: zone, Nazwa: "Strefa fikcyjna" } },
    ] });
  }
  // Granice stref obejmują całą pytaną działkę, więc odczyt planu ogólnego jest w próbie kompletny.
  if (request === "getfeature" && url.pathname.endsWith("/app-pog/wfs") && params.get("TYPENAMES") === "app-pog:StrefaPlanistyczna") {
    const [south, west, north, east] = params.get("BBOX").split(",").map(Number);
    const ring = [south - 10, west - 10, south - 10, east + 10, north + 10, east + 10, north + 10, west - 10, south - 10, west - 10].join(" ");
    const zones = [["17SW", "legalForce"], ["77SU", "adoption"], ["3SJ", "elaboration"]];
    return result("text/xml", '<wfs:FeatureCollection numberMatched="3" numberReturned="3">' + zones.map(([symbol, status]) =>
      "<wfs:member><app-pog:StrefaPlanistyczna><app-pog:oznaczenie>" + symbol + "</app-pog:oznaczenie>"
      + '<app-pog:nazwa xlink:href="x" xlink:title="strefa fikcyjna"/><app-pog:status xlink:href="https://example.org/ProcessStepGeneralValue/' + status + '"/>'
      + "<app-pog:geometria><gml:posList>" + ring + "</gml:posList></app-pog:geometria></app-pog:StrefaPlanistyczna></wfs:member>").join("") + "</wfs:FeatureCollection>");
  }
  // Poprawne odpowiedzi bez wpisów: spis usług gmin i granice planów z Rejestru.
  if (url.pathname.includes("/eziudp/")) return json({ data: [] });
  if (request === "getfeature" && /\/app-(?:mpzp|pog)\/wfs/.test(url.pathname)) return result("text/xml", '<wfs:FeatureCollection numberMatched="0" numberReturned="0"></wfs:FeatureCollection>');
  if (url.pathname.endsWith("/wms-mpzp/ows")) return json({ type: "FeatureCollection", features: [] });
  if (request === "getfeatureinfo" && (url.hostname === "vmpzp.igeomap.pl" || url.pathname.endsWith("KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego"))) return result("text/html", "brak wyniku dla wskazanego obszaru");
  if (url.pathname === "/api/dzinfo") return json({ mpzp: planningReview ? null : { nazwaAktu: "Plan testowy", strefy: [{ etykieta: "MN", opis: "Dane fikcyjne" }] } });
  if (url.pathname === "/api/rwdz-feature-info") return result("text/xml",'<FeatureInfoResponse><Feature><Attribute Name="nazwa_zamierzenia">Fikcyjna inwestycja testowa</Attribute><Attribute Name="stan_sprawy">Test</Attribute></Feature></FeatureInfoResponse>');
  if (request === "getcapabilities") return result("text/xml", '<WMS_Capabilities version="1.3.0"><Capability/></WMS_Capabilities>');
  if (url.hostname === "wms.e-mapa.net") return result("text/xml", '<FeatureInfoResponse><Layer name="app.StrefaPlanistyczna"><Feature><Attribute name="oznaczenie" value="SJ"/><Attribute name="status" value="prawnie wiążący lub realizowany"/><Attribute name="nazwa" value="Strefa testowa"/><Attribute name="maksWysokoscZabudowy" value="12"/></Feature></Layer></FeatureInfoResponse>');
  if (url.pathname.endsWith("ProjektowanePlanyOgolneGmin")) {
    const attribute = (name, value) => '<Attribute Name="' + name + '">' + value + "</Attribute>";
    return result("text/xml", '<FeatureCollection><Layer Name="strefaPlanistyczna">' + attribute("Oznaczenie", "3SJ") + attribute("Nazwa", "Strefa fikcyjna") + attribute("Status", "w opracowaniu")
      + (planningReview ? attribute("Profil podstawowy", "Fikcyjny długi opis strefy do próby przewijania. ".repeat(12)) : "") + "</Layer></FeatureCollection>");
  }
  return json({ status: "ok" });
}
