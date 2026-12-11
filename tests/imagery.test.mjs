import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { mountImageryInfo } from "../app/js/location/imagery-control.js";
import { createOrthoLayer, describeImagery, esriInfoUrl, indexCapabilitiesUrl, indexInfoUrl, indexLayers,
  newestImagery, parseEsriImagery, parseOrthoIndex } from "../app/js/location/imagery.js";

const point = { lat: 53.778, lng: 20.48 };

test("warstwy GUGiK używają WMS Raster dla HD i siatki WMTS EPSG:3857 dla standardu", () => {
  const tileLayer = (url, options) => ({ url, options });
  tileLayer.wms = tileLayer;
  const L = { tileLayer, CRS: { EPSG3857: { code: "EPSG:3857" } } };
  const high = createOrthoLayer(L, "high");
  const standard = createOrthoLayer(L, "current", 19);
  assert.equal(high.url, "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution");
  assert.equal(standard.url.replace("{z}", "19").replace("{y}", "10").replace("{x}", "20"),
    "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image%2Fjpeg&TILEMATRIXSET=EPSG%3A3857&TILEMATRIX=EPSG%3A3857%3A19&TILEROW=10&TILECOL=20");
  assert.equal(high.options.layers, "Raster");
  assert.equal(high.options.crs.code, "EPSG:3857");
  assert.equal(high.options.version, "1.1.1");
  assert.equal(high.options.format, "image/png");
  assert.equal(high.options.crossOrigin, "anonymous");
  assert.equal(standard.options.maxNativeZoom, 19);
  assert.equal(standard.options.crossOrigin, "anonymous");
  assert.equal(standard.options.maxZoom, 19);
});

test("adresy metadanych mają dokładne wartości parametrów i wybierają tylko warstwy arkuszy", () => {
  const xml = "<Name>SkorowidzeOrtofotomapy2027</Name><Name>SkorowidzeOrtofotomapyStarsze</Name><Name>SkorowidzeOrtofotomapyZasiegi2027</Name>";
  const names = indexLayers(xml);
  assert.deepEqual(names, ["SkorowidzeOrtofotomapy2027", "SkorowidzeOrtofotomapyStarsze"]);
  assert.equal(indexCapabilitiesUrl(), "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/SkorowidzeWgAktualnosci?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1");
  assert.equal(indexInfoUrl(point, names), "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/SkorowidzeWgAktualnosci?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&SRS=EPSG%3A3857&BBOX=2279663.171%2C7128063.760%2C2279983.171%2C7128383.760&WIDTH=640&HEIGHT=640&FORMAT=image%2Fpng&STYLES=&LAYERS=SkorowidzeOrtofotomapy2027%2CSkorowidzeOrtofotomapyStarsze&QUERY_LAYERS=SkorowidzeOrtofotomapy2027%2CSkorowidzeOrtofotomapyStarsze&X=320&Y=320&INFO_FORMAT=text%2Fhtml&FEATURE_COUNT=10");
  assert.equal(esriInfoUrl(point, 18), "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify?f=json&geometry=2279823.171%2C7128223.760&geometryType=esriGeometryPoint&sr=3857&layers=visible%3A5%2C6%2C7%2C8%2C9%2C10%2C11%2C12%2C13%2C14%2C15%2C16%2C17%2C18&tolerance=1&mapExtent=2279746.734%2C7128147.323%2C2279899.608%2C7128300.197&imageDisplay=256%2C256%2C96&returnGeometry=false");
});

test("odczytuje datę zdjęcia i piksel z metadanych bez wykonywania ich skryptu", () => {
  const arkusz = (date, pixels, color = "RGB") => `skorDo5cm.push({aktualnosc:"${date}", wielkoscPiksela:"${pixels}", kolor:"${color}", dt_pzgik:"2026-01-01"});`;
  const result = parseOrthoIndex([
    arkusz("2025-04-10", ".05"), arkusz("2025-04-13", "0,08"), arkusz("2025-04-13", "0,05"),
    arkusz("2026-06-22", "0.05", "CIR"), arkusz("2026-02-31", ".04"),
    arkusz("2025-03-22", ".25"), arkusz("2026-01-12", ".25"),
  ].join("\n"));
  assert.deepEqual(result, { high: { date: "2025-04-13", meters: .05 }, current: { date: "2026-01-12", meters: .25 } });
  assert.match(describeImagery(result.high), /5 cm/);
  assert.equal(newestImagery([{ info: result.high }, { info: result.current }]).info, result.current);
  const row = { layerId: 10, attributes: { SRC_DATE: "20250305", SRC_RES: "0.42", ReleaseName: "2026.R01" } };
  assert.deepEqual(parseEsriImagery({ results: [row] }), { date: "2025-03-05", meters: .42 });
  assert.equal(parseEsriImagery({ results: [row, { ...row, attributes: { SRC_DATE: "20240414", SRC_RES: ".42" } }] }), null);
});

test("zmiana środka lub warstwy odrzuca spóźnione metadane", async () => {
  const { document } = createFakeDom();
  const host = document.createElement("div");
  const events = new Map();
  let resolve;
  const control = mountImageryInfo(host, {
    gugik: () => new Promise((callback) => { resolve = callback; }),
    esri: async () => null,
  });
  control.attach({ getZoom: () => 17, getCenter: () => point,
    on: (event, handler) => events.set(event, handler), off: (event) => events.delete(event) });
  control.select("high");
  const [panel] = host.children;
  const [button, status, list] = panel.children;
  button.click();
  assert.match(status.textContent, /Sprawdzanie/);
  events.get("moveend")();
  resolve({ high: { date: "2025-08-14", meters: .05 }, current: null });
  await new Promise((done) => setImmediate(done));
  assert.equal(list.hidden, true);
  assert.match(status.textContent, /punktu w środku/);
  control.select("archive");
  assert.equal(panel.hidden, true);
  control.cleanup();
  assert.equal(events.size, 0);
});
