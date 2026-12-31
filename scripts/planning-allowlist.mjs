import { PLANNING_LAYERS, EMAPA_POG_BASE, nationalInfoUrl, buildPlanningGetMapUrl, buildMpzpInfoUrl, buildDzinfoUrl,
  buildEmapaCapabilitiesUrl, buildEmapaInfoUrl, buildRuPlanInfoUrl, POG_RU_STATUSES, RU_PLAN_INFO_RADIUS } from "../app/js/modules/dzialki/planning-services.js";
import { buildCityPogUrl, buildIgeomapPogUrl, CITY_POG } from "../app/js/modules/dzialki/pog-info.js";
import { buildPlanAreaUrl } from "../app/js/modules/dzialki/mpzp-parcel.js";
import { buildPlanActsUrl } from "../app/js/modules/dzialki/mpzp-acts.js";
import { buildCityPlanUrl } from "../app/js/modules/dzialki/mpzp-city.js";
import { citySource } from "../app/js/modules/dzialki/mpzp-local-sources.js";
import { buildPogAreaUrl } from "../app/js/modules/dzialki/pog-parcel.js";
import { buildDraftInfoUrl, buildDraftShapeUrl } from "../app/js/modules/dzialki/pog-draft.js";
import { NATIONAL, NATIONAL_PARTS } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { PLANNING_LEGEND_URLS } from "../app/js/modules/dzialki/planning-layers.js";
import { capabilitiesUrl, communeQuery, municipalInfoUrl, municipalUrl, registryUrl, registeredMapUrl, pointInfoUrl } from "../app/js/modules/dzialki/mpzp-municipal.js";

function sameParameters(left, right) {
  const a = [...left.searchParams.entries()].sort(), b = [...right.searchParams.entries()].sort();
  return left.origin === right.origin && left.pathname === right.pathname && JSON.stringify(a) === JSON.stringify(b);
}
export function isAllowedPlanningRequest(raw, method) {
  let url;
  try { url = new URL(raw); } catch { return false; }
  if (method !== "GET" || url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return false;
  if (Object.values(PLANNING_LEGEND_URLS).includes(url.href)) return true;
  const params = url.searchParams;
  try {
    if (url.pathname === "/eziudp/api.php") return [registryUrl(params.get("teryt")), registryUrl(params.get("teryt"), "MPZP", "pobierania")].includes(url.href);
    if (/AktPlanowaniaPrzestrzennego(?:\.MPZP)?$/.test(params.get("TYPENAMES") ?? "") && params.get("REQUEST") === "GetFeature") {
      const [south, west, north, east] = (params.get("BBOX") ?? "").split(",").map(Number);
      const register = url.origin === "https://rejestr-urbanistyczny.gov.pl";
      return west < east && south < north && url.href === buildPlanAreaUrl([west, south, east, north], register ? undefined : url.origin + url.pathname);
    }
    if (params.get("TYPENAMES") === "app-mpzp:DokumentFormalny") return url.href === buildPlanActsUrl((params.get("RESOURCEID") ?? "").split(","));
    const zoneType = /^(?:app-pog:|ms:app\.)(StrefaPlanistyczna|ObszarUzupelnieniaZabudowy)$/.exec(params.get("TYPENAMES") ?? "")?.[1];
    if (zoneType && params.get("REQUEST") === "GetFeature") {
      const [south, west, north, east] = (params.get("BBOX") ?? "").split(",").map(Number);
      const register = url.origin === "https://rejestr-urbanistyczny.gov.pl";
      return west < east && south < north
        && url.href === buildPogAreaUrl(register ? "ru" : "igeomap", zoneType, [west, south, east, north], url.pathname.slice(-6));
    }
    const drawn = [NATIONAL.layers, ...NATIONAL_PARTS].find(names => names.join(",") === params.get("layers"));
    if (url.origin + url.pathname === NATIONAL.endpoint && params.get("request") === "GetMap" && drawn) {
      const box = (params.get("bbox") ?? "").split(",").map(Number), width = Number(params.get("width"));
      return box.length === 4 && box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] && [620, 1240].includes(width)
        && url.href === registeredMapUrl({ ...NATIONAL, layers: drawn }, buildPlanningGetMapUrl("mpzp", box, width, width * 420 / 620), box);
    }
    const wroclaw = citySource("026401");
    if (url.href.startsWith(wroclaw.server + "/")) {
      if (url.origin + url.pathname === wroclaw.endpoint) {
        const box = (params.get("bbox") ?? "").split(",").map(Number), [width, height] = (params.get("size") ?? "").split(",").map(Number);
        return box.length === 4 && box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] && ["1024,1024", "620,420", "1240,840"].includes(width + "," + height)
          && url.href === registeredMapUrl(wroclaw, buildPlanningGetMapUrl("mpzp", box, width, height), box);
      }
      const place = (params.get("geometry") ?? "").split(",").map(Number);
      return Object.values(wroclaw.planLayers).some(layer => url.href === buildCityPlanUrl(wroclaw.server, layer, place.length === 4 ? place : { lng: place[0], lat: place[1] }));
    }
    const olsztyn ="https://msipmo.olsztyn.eu/inspire/services/inspire/mpzp_WMS/MapServer/WMSServer";
    if (url.origin + url.pathname === olsztyn) {
      if (url.href === capabilitiesUrl("286201", olsztyn)) return true;
      const box = (params.get("bbox") ?? params.get("BBOX") ?? "").split(",").map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || box[0] >= box[2] || box[1] >= box[3]) return false;
      const layers = ["LU.ZoningElement"];
      if (params.get("request") === "GetMap") return url.href === registeredMapUrl({ endpoint: olsztyn, layers, crs: "EPSG:4326" },
        buildPlanningGetMapUrl("mpzp", box), box);
      return url.href === pointInfoUrl(olsztyn, "LU.ZoningElement,LU.SpatialPlan", { lat: (box[1]+box[3])/2, lng: (box[0]+box[2])/2 });
    }
    const krakow = "https://msip.um.krakow.pl/arcgis/services/Obserwatorium/BP_MPZP/MapServer/WMSServer";
    if (url.origin + url.pathname === krakow) {
      if (url.href === capabilitiesUrl("126101",krakow)) return true;
      const layers = ["5","6","7"];
      const box = (params.get("bbox") ?? params.get("BBOX") ?? "").split(",").map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || box[0]>=box[2] || box[1]>=box[3]) return false;
      if (params.get("request")==="GetMap") return url.href === registeredMapUrl({endpoint:krakow,layers,crs:"EPSG:4326"},buildPlanningGetMapUrl("mpzp",box),box);
      return url.href === pointInfoUrl(krakow,layers.join(","),{ lat:(box[1]+box[3])/2, lng:(box[0]+box[2])/2 });
    }
    if (url.origin + url.pathname === PLANNING_LAYERS.mpzp.url && params.get("REQUEST") === "GetFeatureInfo") {
      const box = (params.get("BBOX") ?? "").split(",").map(Number);
      return box.length === 4 && box.every(Number.isFinite)
        && url.href === nationalInfoUrl({ lat: (box[1]+box[3])/2, lng: (box[0]+box[2])/2 });
    }
    if (url.origin === "https://mapy.geoportal.gov.pl" && params.has("geometry")) {
      const { x, y, xmin, ymin, xmax, ymax } = JSON.parse(params.get("geometry"));
      if ([x,y].every(Number.isFinite)) return url.href === communeQuery({ x, y }, 4326);
      return [xmin,ymin,xmax,ymax].every(Number.isFinite) && xmin < xmax && ymin < ymax
        && url.href === communeQuery({ xmin,ymin,xmax,ymax }, 3857);
    }
    if (url.origin === "https://vmpzp.igeomap.pl" && /^\/cgi-bin\/plany\/\d{6}$/.test(url.pathname)) {
      const code = url.pathname.slice(-6);
      if (url.href === capabilitiesUrl(code)) return true;
      const box = (params.get("bbox") ?? params.get("BBOX") ?? "").split(",").map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || box[0] >= box[2] || box[1] >= box[3]) return false;
      if (params.get("request") === "GetMap") {
        const layers = params.get("layers").split(",");
        if (!layers.every(name => ["app.RysunkiAktuPlanowania.MPZP","str","pow","lin","pkt","lzb","gra"].includes(name))) return false;
        return url.href === registeredMapUrl({ endpoint: municipalUrl(code), layers, crs: "EPSG:3857" }, buildPlanningGetMapUrl("mpzp", box), box);
      }
      return url.href === municipalInfoUrl(code, { lat: (box[1]+box[3])/2, lng: (box[0]+box[2])/2 });
    }
    if (url.origin === "https://analizator-nieruchomosci.onrender.com") {
      if (url.pathname === "/api/dzinfo") return url.href === buildDzinfoUrl(params.get("id"));
      if (url.pathname === "/api/mpzp-gmina-info") {
        if (!params.has("lat") || !params.has("lon")) return false;
        return url.href === buildMpzpInfoUrl({ lat: Number(params.get("lat")), lng: Number(params.get("lon")) }, params.get("teryt"));
      }
    }
    for (const [id, def] of Object.entries(PLANNING_LAYERS)) {
      if (url.origin + url.pathname !== def.url || params.get("request") !== "GetMap" || params.get("layers") !== def.layers) continue;
      const bbox = (params.get("bbox") ?? "").split(",").map(Number);
      if (bbox.length !== 4 || !bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) return false;
      return url.href === buildPlanningGetMapUrl(id, bbox, Number(params.get("width")), Number(params.get("height")));
    }
    if (url.origin + url.pathname === PLANNING_LAYERS.pogDraftGugik.url && params.has("REQUEST")) {
      const box = (params.get("BBOX") ?? "").split(",").map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || box[0] >= box[2] || box[1] >= box[3]) return false;
      return url.href === (params.get("REQUEST") === "GetMap" ? buildDraftShapeUrl(box, params.get("LAYERS")) : buildDraftInfoUrl([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]));
    }
    if (url.origin === "https://rejestr-urbanistyczny.gov.pl" && params.get("REQUEST") === "GetFeatureInfo") {
      const kind = url.pathname.match(/^\/uslugi-sieciowe\/wms-(pog|mpzp)\/ows$/)?.[1];
      const bbox = (params.get("BBOX") ?? "").split(",").map(Number);
      if (!kind || bbox.length !== 4 || !bbox.every(Number.isFinite)
          || Math.abs(bbox[2] - bbox[0] - 2 * RU_PLAN_INFO_RADIUS) > 1e-8
          || Math.abs(bbox[3] - bbox[1] - 2 * RU_PLAN_INFO_RADIUS) > 1e-8) return false;
      const point = { lat: (bbox[0] + bbox[2]) / 2, lng: (bbox[1] + bbox[3]) / 2 };
      return kind === "mpzp" ? url.href === buildRuPlanInfoUrl(kind, point)
        : Object.keys(POG_RU_STATUSES).some(id => url.href === buildRuPlanInfoUrl(kind, point, id));
    }
    if (url.origin === "https://pog.igeomap.pl" && params.get("REQUEST") === "GetFeatureInfo") {
      const box = (params.get("BBOX") ?? "").split(",").map(Number);
      return box.length === 4 && box.every(Number.isFinite) && url.href === buildIgeomapPogUrl(url.pathname.slice(-6), [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
    }
    const city = Object.values(CITY_POG).find(item => item.endpoint === url.origin + url.pathname);
    if (city && params.get("REQUEST") === "GetFeatureInfo") {
      const box = (params.get("BBOX") ?? "").split(",").map(Number);
      return box.length === 4 && box.every(Number.isFinite) && url.href === buildCityPogUrl(city, { lat: (box[0] + box[2]) / 2, lng: (box[1] + box[3]) / 2 });
    }
    if (url.origin === "https://wms.e-mapa.net" && /^\/cgi-bin\/pog\/\d{6}$/.test(url.pathname)) {
      const teryt = url.pathname.slice(-6);
      if (url.href === buildEmapaCapabilitiesUrl(teryt)) return true;
      const boxText = (params.get("BBOX") ?? "").split(","), box = boxText.map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || box[0] >= box[2] || box[1] >= box[3]) return false;
      if (params.get("REQUEST") === "GetFeatureInfo") {
        if (Math.abs(box[2] - box[0] - 40) > 1e-7 || Math.abs(box[3] - box[1] - 40) > 1e-7) return false;
        const expected = new URL(buildEmapaInfoUrl(teryt, [box[0] + 20, box[1] + 20]));
        expected.searchParams.set("BBOX", params.get("BBOX"));
        return sameParameters(url, expected);
      }
      if (params.get("REQUEST") === "GetMap") {
        const width = Number(params.get("WIDTH")), height = Number(params.get("HEIGHT"));
        if (![width, height].every((n) => Number.isInteger(n) && n >= 16 && n <= 1200)
            || !boxText.every((n) => /^-?\d+\.\d{2}$/.test(n))) return false;
        const expected = EMAPA_POG_BASE + teryt + "?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=app.StrefaPlanistyczna%2Capp.StrefaPlanistyczna-etykiety&STYLES=%2C&SRS=EPSG:2180&BBOX="
          + boxText.join(",") + "&WIDTH=" + width + "&HEIGHT=" + height + "&FORMAT=image/png&TRANSPARENT=TRUE";
        return url.href === expected;
      }
    }
  } catch { return false; }
  return false;
}
