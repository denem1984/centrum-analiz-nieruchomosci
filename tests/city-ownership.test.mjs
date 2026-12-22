import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { createFakeLeaflet } from "./helpers/fake-leaflet.mjs";
import { resetDzialkiState, updateDzialkiState, getDzialkiState } from "../app/js/modules/dzialki/state.js";
import { mountThematicLayers } from "../app/js/modules/dzialki/thematic-layers.js";
import { reportMapLegends } from "../app/js/modules/dzialki/report-data.js";
import { CITY_OWNERSHIP, CITY_OWNERSHIP_SOURCES, buildCityOwnershipUrl, cityOwnershipForFeatures, createCityOwnershipLayer,
  resetCityOwnership } from "../app/js/modules/dzialki/city-ownership.js";

const flush = async () => { for (let i = 0; i < 12; i += 1) await new Promise(resolve => setImmediate(resolve)); };
const parcel = (id, group = null) => ({ type: "Feature", properties: { id_dzialki: id, GRUPA_REJESTROWA: group },
  geometry: { type: "Polygon", coordinates: [[[18.98, 50.12], [18.99, 50.12], [18.99, 50.13], [18.98, 50.13], [18.98, 50.12]]] } });

async function show(t, features, sources, zoom = 17) {
  resetDzialkiState(); resetCityOwnership();
  const dom = createFakeDom(), leaflet = createFakeLeaflet(), timers = [], requests = [];
  const first = dom.document.createElement("div"), second = dom.document.createElement("div");
  dom.document.body.append(first, second);
  const map = leaflet.L.map(dom.document.createElement("div"), {});
  map.setView([50.123, 18.987], zoom);
  const controller = mountThematicLayers(first, second, { document: dom.document, subscribeBackendStatus: () => () => {},
    getBackendStatus: () => ({ state: "ready" }), groupCache: new Map(), nowFn: () => 0,
    setTimeoutFn: (fn, delay) => timers.push({ fn, delay }), clearTimeoutFn: id => { timers[id - 1] = null; },
    fetchImpl: async (url, { method }) => {
      assert.equal(method, "GET");
      requests.push(url);
      if (url === CITY_OWNERSHIP_SOURCES) return sources ? Response.json({ sources }) : new Response("", { status: 404 });
      if (url.includes("/api/ownership-national?")) return Response.json({ type: "FeatureCollection", features });
      return new Response("");
    } });
  t.after(() => { controller.cleanup(); resetDzialkiState(); resetCityOwnership(); });
  controller.attach(map, leaflet.L);
  const load = async () => { for (const [i, timer] of timers.entries()) if (timer?.delay === 350) { timers[i] = null; timer.fn(); } await flush(); };
  const input = dom.document.getElementById("dzialki-thematic-ownership");
  input.checked = true; input.dispatch("change");
  await load();
  const city = () => leaflet.layers.filter(layer => layer.options?.className === "dzialki-thematic-tile-ownership-city" && map.hasLayer(layer));
  return { ...dom, ...leaflet, map, requests, load, city,
    status: () => dom.document.querySelectorAll("[data-thematic-status]").find(node => node.dataset.thematicStatus === "ownership").textContent };
}

test("każde miasto ma zasięg i legendę bez powtórzonych kolorów", () => {
  assert.deepEqual(CITY_OWNERSHIP.map(city => city.id), ["krakow", "zory", "tychy", "piekary", "sosnowiec"]);
  for (const city of CITY_OWNERSHIP) {
    assert.equal(new Set(city.legend.map(([color]) => color)).size, city.legend.length);
    assert.ok(city.bounds[0] < city.bounds[2] && city.bounds[1] < city.bounds[3]);
    assert.equal(cityOwnershipForFeatures([parcel(city.county + "01_1.9999.1")], 17), city);
    assert.equal(cityOwnershipForFeatures([parcel(city.county + "01_1.9999.1")], 13), null);
  }
  assert.equal(cityOwnershipForFeatures([parcel("206101_1.9999.1")], 17), null, "Białystok ma osobne źródło grup");
});

test("miasto bez grup rejestrowych dostaje mapę miejską, a działki sąsiadów zachowują krajową", async t => {
  const fake = await show(t, [parcel("247701_1.9999.AR_9.1/2"), parcel("241402_2.9999.1", "7")], ["tychy"]);
  assert.equal(fake.city().length, 1);
  assert.equal(fake.city()[0].options.crossOrigin, "anonymous");
  assert.deepEqual(fake.geoJsonLayers.at(-1).data.features.map(item => item.properties.id_dzialki), ["241402_2.9999.1"]);
  assert.match(fake.status(), /Mapa miejska: Tychy/);
  assert.match(fake.document.body.textContent, /Mapa własności - Tychy/);
  fake.map.fire("moveend");
  assert.equal(fake.city().length, 0);
  await fake.load();
  assert.equal(fake.city().length, 1);
  assert.equal(fake.requests.filter(url => url === CITY_OWNERSHIP_SOURCES).length, 1);
  assert.equal(fake.document.body.textContent.split("Mapa własności - Tychy").length, 2, "jedna legenda miasta");
});

test("bez wsparcia usługi, dla innego powiatu i przy podanych grupach zostaje mapa krajowa", async t => {
  const cases = [[[parcel("247701_1.9999.1")], null, 1], [[parcel("247701_1.9999.1")], ["krakow"], 1],
    [[parcel("301901_1.9999.1", "7")], ["tychy"], 0], [[parcel("247701_1.9999.1", "7")], ["tychy"], 0]];
  for (const [features, sources, checks] of cases) {
    const fake = await show(t, features, sources);
    assert.equal(fake.city().length, 0);
    assert.equal(fake.geoJsonLayers.at(-1).data.features.length, 1);
    assert.equal(fake.requests.filter(url => url === CITY_OWNERSHIP_SOURCES).length, checks);
  }
});

test("kafelek ma dokładny adres usługi, a w Żorach mieści się w skali serwera 1:10 000", () => {
  assert.equal(buildCityOwnershipUrl("tychy", [1, 2, 3, 4]),
    "https://analizator-nieruchomosci.onrender.com/api/ownership-map?source=tychy&bbox=1%2C2%2C3%2C4&width=256&height=256");
  const zory = CITY_OWNERSHIP.find(city => city.id === "zory");
  let start;
  const L = { CRS: {}, tileLayer: { wms: url => ({ getTileUrl: () => url + "?width=256&bbox=1,2,3,4", on: (_name, fn) => { start = fn; } }) } };
  const layer = createCityOwnershipLayer(L, zory);
  for (let z = zory.minZoom; z <= 22; z += 1) {
    const url = new URL(layer.getTileUrl({ z }));
    assert.equal(url.searchParams.get("bbox"), "1,2,3,4");
    assert.ok(40075016.68557849 / 2 ** z / Number(url.searchParams.get("width")) / 0.00028 < 10000, "zoom " + z);
  }
  const tile = { dataset: {} };
  start({ tile });
  assert.deepEqual(tile.dataset, { reportPlanningLayer: "ownership", ownershipCity: "zory" });
});

test("PDF dostaje legendę miasta, a krajową tylko przy widocznych działkach sąsiadów", () => {
  resetDzialkiState();
  updateDzialkiState({ thematicLayers: { ...getDzialkiState().thematicLayers, ownership: true } });
  const labels = (visible, ownership) => reportMapLegends(getDzialkiState(), "", visible, null, ownership).map(({ label }) => label);
  assert.deepEqual(labels(["ownership"], { city: "zory", parcels: false }), ["Mapa własności - Żory"]);
  assert.deepEqual(labels(["ownership"], { city: "zory", parcels: true }), ["Mapa własności - Żory", "Mapa własności - grupy rejestrowe"]);
  assert.deepEqual(labels(["ownership"], { city: null, parcels: true }), ["Mapa własności - grupy rejestrowe"]);
  assert.deepEqual(labels([], { city: "zory", parcels: false }), []);
  assert.match(reportMapLegends(getDzialkiState(), "", ["ownership"], null, { city: "zory" })[0].notes[0], /Kreskowanie/);
  resetDzialkiState();
});
