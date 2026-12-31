import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedPlanningRequest } from "./planning-allowlist.mjs";
import { isAllowedBrowserRequest } from "./browser-smoke.mjs";
import { buildPlanningGetMapUrl, buildMpzpInfoUrl, buildDzinfoUrl, buildEmapaCapabilitiesUrl,
  buildEmapaInfoUrl, buildRuPlanInfoUrl } from "../app/js/modules/dzialki/planning-services.js";
import { buildCityPogUrl, buildIgeomapPogUrl, CITY_POG } from "../app/js/modules/dzialki/pog-info.js";
import { buildPogAreaUrl } from "../app/js/modules/dzialki/pog-parcel.js";
import { buildDraftInfoUrl, buildDraftShapeUrl } from "../app/js/modules/dzialki/pog-draft.js";
import { mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { PLANNING_LEGEND_URLS } from "../app/js/modules/dzialki/planning-layers.js";
import { capabilitiesUrl, communeQuery, municipalInfoUrl, municipalUrl, registeredMapUrl, registryUrl } from "../app/js/modules/dzialki/mpzp-municipal.js";

test("allowlista planowania dopuszcza wyłącznie używane URL-e GET i wymaga scenariusza planowania", () => {
  const olsztyn = "https://msipmo.olsztyn.eu/inspire/services/inspire/mpzp_WMS/MapServer/WMSServer";
  const urls = [
    capabilitiesUrl("286201", olsztyn),
    olsztyn + "?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=LU.ZoningElement%2CLU.SpatialPlan&QUERY_LAYERS=LU.ZoningElement%2CLU.SpatialPlan&SRS=EPSG%3A4326&BBOX=20.49695000%2C53.78435000%2C20.49705000%2C53.78445000&WIDTH=101&HEIGHT=101&X=50&Y=50&INFO_FORMAT=text%2Fhtml&FEATURE_COUNT=8&FORMAT=image%2Fpng&STYLES=",
    olsztyn + "?service=WMS&request=GetMap&layers=LU.ZoningElement&styles=&format=image%2Fpng&transparent=true&version=1.1.1&width=1024&height=1024&srs=EPSG%3A4326&bbox=20.48%2C53.77%2C20.5%2C53.8",
    capabilitiesUrl("998877"), communeQuery({ x: 17, y: 53 }, 4326),
    communeQuery({ xmin: 1, ymin: 2, xmax: 3, ymax: 4 }, 3857), municipalInfoUrl("998877", { lat: 53, lng: 17 }),
    registryUrl("998877"), registeredMapUrl({endpoint:municipalUrl("998877"),layers:["str","pow"],crs:"EPSG:3857"}, buildPlanningGetMapUrl("mpzp",[1,2,3,4]),[1,2,3,4]),
    ...["mpzp", "pogAdopted", "pogPending", "pogDraftRu", "pogDraftGugik"].map((id) => buildPlanningGetMapUrl(id, [1,2,3,4])),
    buildMpzpInfoUrl({lat:53,lng:17}, "998877"),
    buildDzinfoUrl("998877_2.0001.12/3"), buildEmapaCapabilitiesUrl("998877"), buildEmapaInfoUrl("998877", [500000,600000]),
    buildDraftInfoUrl([500000.25, 600000.75]), ...["strefaPlanistyczna", "obszarUzupelnieniaZabudowy"].map(layer => buildDraftShapeUrl([500000.25, 600000, 500050.25, 600050], layer)),
    buildRuPlanInfoUrl("mpzp", { lat: 53.123456789, lng: 20.987654321 }),
    ...["pogAdopted", "pogPending", "pogDraftRu"].map(id => buildRuPlanInfoUrl("pog", { lat: 53.123456789, lng: 20.987654321 }, id)),
    buildIgeomapPogUrl("998877", [500000, 600000]), ...Object.values(CITY_POG).map(city => buildCityPogUrl(city, { lat: 54.5, lng: 18.5 })),
    ...["StrefaPlanistyczna", "ObszarUzupelnieniaZabudowy"].flatMap(type => ["ru", "igeomap"].map(service => buildPogAreaUrl(service, type, [500000, 600000, 500050, 600040], "998877"))),
    ...[0.25, 1, 4].flatMap(scale => (({ url, parts }) => [url, ...parts.map(part => part.url)])(mpzpDrawing({ type: "Polygon", coordinates: [[[17, 53], [17.001, 53], [17.001, 53.001], [17, 53.001], [17, 53]]] }, undefined, scale))),
    ...Object.values(PLANNING_LEGEND_URLS),
    "https://wms.e-mapa.net/cgi-bin/pog/998877?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=app.StrefaPlanistyczna%2Capp.StrefaPlanistyczna-etykiety&STYLES=%2C&SRS=EPSG:2180&BBOX=345609.86,571593.31,348650.86,574627.37&WIDTH=265&HEIGHT=264&FORMAT=image/png&TRANSPARENT=TRUE",
  ];
  for (const url of urls) {
    assert.equal(isAllowedPlanningRequest(url, "GET"), true, url);
    assert.equal(isAllowedPlanningRequest(url, "POST"), false);
    assert.equal(isAllowedPlanningRequest(url + "&extra=1", "GET"), false);
    assert.equal(isAllowedBrowserRequest(url, "GET", { planningLayers: true }), true);
    assert.equal(isAllowedBrowserRequest(url, "GET"), false);
    assert.equal(isAllowedPlanningRequest(url.replace("https:", "http:"), "GET"), false);
  }
  assert.equal(isAllowedPlanningRequest(buildPlanningGetMapUrl("mpzp", [1,2,3,4]).replace("EPSG%3A3857", "EPSG%3A2180"), "GET"), false);
  assert.equal(isAllowedPlanningRequest("https://example.org/api/mpzp-gmina-info?teryt=998877&lat=53&lon=17", "GET"), false);
});
