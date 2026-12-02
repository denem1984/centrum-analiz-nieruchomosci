import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHIVE_WMS_URL,
  BASE_LAYER_OPTIONS,
  archiveWmsOptionsForYear,
  createBaseLayers,
} from "../app/js/modules/dzialki/layers-base.js";
import { ARCHIVE_HD_WMS_URL, BASE_LAYER_OPTIONS as SHARED_BASES, createBaseLayers as createSharedBases } from "../app/js/location/map-basemaps.js";

const expectedUrl = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime";
const expectedHdUrl = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime";
const expectedTimes = new Map([
  [1995, "1995-12-01"],
  [2004, "2004-12-01"],
  [2015, "2015-12-01"],
  [2025, "2025-11-01"],
]);

test("archiwalny WMS zachowuje starsze lata i wybiera działające archiwum HD od 2012 roku", () => {
  assert.equal(ARCHIVE_WMS_URL, expectedUrl);
  assert.equal(ARCHIVE_HD_WMS_URL, expectedHdUrl);
  const calls = [];
  const leaflet = {
    CRS: { EPSG3857: "EPSG:3857" },
    GridLayer: { extend: () => class {} },
    tileLayer: Object.assign(
      (url, options) => ({ url, options }),
      { wms: (url, options) => { calls.push({ url, options }); return { url, options }; } },
    ),
  };
  const layers = createBaseLayers(leaflet);

  for (const [year, time] of expectedTimes) {
    const layer = layers.archive(year);
    const high = year >= 2012;
    assert.equal(layer.url, high ? expectedHdUrl : expectedUrl);
    assert.deepEqual(layer.options, {
      pane: "tilePane",
      layers: high ? "Image" : "Raster",
      styles: "default",
      version: "1.3.0",
      format: "image/png",
      transparent: true,
      time,
      ...(high && { minZoom: 14 }),
      maxZoom: 22,
      crs: "EPSG:3857",
      attribution: "© GUGiK — ortofotomapy archiwalne",
    });
  }
  assert.equal(calls.filter(({ url }) => url === expectedUrl).length, 2);
  assert.equal(calls.filter(({ url }) => url === expectedHdUrl).length, 2);
  assert.equal(layers.archive(2011).url, expectedUrl);
  assert.equal(layers.archive(2012).url, expectedHdUrl);
  assert.deepEqual([...expectedTimes].map(([year]) => archiveWmsOptionsForYear(year).time),
    [...expectedTimes.values()]);
});

test("atrybucja OpenStreetMap wskazuje contributors i oficjalną stronę praw autorskich", () => {
  const attribution = BASE_LAYER_OPTIONS.osm.attribution;
  assert.match(attribution, /© <a /);
  assert.match(attribution, /href="https:\/\/www\.openstreetmap\.org\/copyright"/);
  assert.match(attribution, />OpenStreetMap contributors<\/a>/);
});

test("wspólny katalog daje wszystkim mapom osiem podkładów i zaczyna od OpenStreetMap", () => {
  const tile = (url, options) => ({ url, options });
  const layers = createSharedBases({ tileLayer: Object.assign(tile, { wms: tile }), GridLayer: { extend: () => class {} } });
  assert.equal(BASE_LAYER_OPTIONS, SHARED_BASES);
  assert.equal(createBaseLayers, createSharedBases);
  const expected = ["osm", "topographic", "relief", "elevation", "high", "current", "esri", "archive"];
  assert.deepEqual(Object.keys(SHARED_BASES), expected);
  assert.deepEqual(Object.keys(layers), expected);
  assert.equal(layers.osm.url, "https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  assert.equal(layers.high.url, "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution");
  assert.equal(new URL(layers.current.url).pathname, "/wss/service/PZGIK/ORTO/WMTS/StandardResolution");
  assert.equal(new URL(layers.current.url).searchParams.get("REQUEST"), "GetTile");
  assert.equal(layers.esri.url, "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}");
  assert.equal(layers.topographic.url, "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}");
});
