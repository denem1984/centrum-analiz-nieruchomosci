import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { createFakeLeaflet } from "./helpers/fake-leaflet.mjs";
import { mountRasterMonitor } from "../app/js/modules/dzialki/raster-monitor.js";
import { resetDzialkiState, updateDzialkiState, getDzialkiState } from "../app/js/modules/dzialki/state.js";
import { mountThematicLayers } from "../app/js/modules/dzialki/thematic-layers.js";
import { reportMapLegends } from "../app/js/modules/dzialki/report-data.js";
import { createSearchApi } from "../app/js/modules/dzialki/search.js";
import { withBialystokGroup } from "../app/js/modules/dzialki/bialystok-group.js";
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
  const load = async () => { for (const [i, timer] of timers.entries()) if (timer?.delay === 350 || timer?.delay === 0) { timers[i] = null; timer.fn(); } await flush(); };
  const input = dom.document.getElementById("dzialki-thematic-ownership");
  input.checked = true; input.dispatch("change");
  await load();
  const city = () => leaflet.layers.filter(layer => layer.options?.className === "dzialki-thematic-tile-ownership-city" && map.hasLayer(layer));
  return { ...dom, ...leaflet, map, requests, load, city,
    status: () => dom.document.querySelectorAll("[data-thematic-status]").find(node => node.dataset.thematicStatus === "ownership").textContent };
}

test("każde miasto ma zasięg i legendę bez powtórzonych kolorów", () => {
  assert.deepEqual(CITY_OWNERSHIP.map(city => city.id), ["krakow", "zory", "tychy", "piekary", "sosnowiec", "wroclawski"]);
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
  assert.match(fake.status(), /Mapa lokalna: Tychy/);
  assert.match(fake.document.body.textContent, /Mapa własności - Tychy/);
  fake.map.fire("moveend");
  assert.equal(fake.city().length, 0);
  await fake.load();
  assert.equal(fake.city().length, 1);
  assert.equal(fake.requests.filter(url => url.includes("/api/ownership-national?")).length, 1, "ten sam widok nie pobiera działek drugi raz");
  assert.equal(fake.requests.filter(url => url === CITY_OWNERSHIP_SOURCES).length, 1);
  assert.equal(fake.document.body.textContent.split("Mapa własności - Tychy").length, 2, "jedna legenda miasta");
});

function monitorTiles(t, options) {
  const dom = createFakeDom(), leaflet = createFakeLeaflet(), timers = new Map();
  let clock = 0, next = 0, requests = 0;
  const map = leaflet.L.map(dom.document.createElement("div"), {});
  const layer = leaflet.L.tileLayer.wms("https://example.test/wlasnosc", {});
  layer.getTileUrl = () => "https://example.test/kafelek";
  const status = dom.document.createElement("p"), retry = dom.document.createElement("button");
  const monitor = mountRasterMonitor(map, layer, status, retry, { ...options, nowFn: () => clock, clearTimeoutFn: id => timers.delete(id),
    setTimeoutFn: (fn, delay) => { timers.set(++next, { fn, at: clock + delay }); return next; } });
  t.after(() => monitor.cleanup());
  const tiles = Array.from({ length: 6 }, (_, x) => {
    const el = { complete: false, naturalWidth: 0, naturalHeight: 0, dataset: {}, removeAttribute() {}, set src(_url) { requests += 1; } };
    const tile = { current: true, el, coords: { x, y: 1, z: 17 } };
    layer._tiles[x] = tile;
    layer.fire("tileloadstart", { tile: el, coords: tile.coords });
    return tile;
  });
  return { status, retry, requests: () => requests,
    tick(ms) {
      for (const end = clock + ms; clock < end;) {
        clock += 100;
        for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.fn(); }
      }
    },
    fail: index => layer.fire("tileerror", { tile: tiles[index].el, coords: tiles[index].coords }),
    load(index) {
      Object.assign(tiles[index].el, { complete: true, naturalWidth: 256, naturalHeight: 256 });
      layer.fire("tileload", { tile: tiles[index].el, coords: tiles[index].coords });
    } };
}

test("niedziałający serwer miasta kończy czekanie po czterech błędach, a spóźniony obraz je wznawia", t => {
  const fake = monitorTiles(t, { stopWhenSilent: true });
  fake.tick(10500);
  assert.equal(fake.status.dataset.state, "loading", "powolna odpowiedź bez błędów niczego nie kończy");
  for (const index of [0, 1, 2]) fake.fail(index);
  assert.equal(fake.status.dataset.state, "loading");
  const before = fake.requests();
  fake.fail(3);
  assert.equal(fake.status.dataset.state, "incomplete");
  assert.equal(fake.retry.hidden, false);
  fake.tick(8000);
  assert.equal(fake.requests(), before, "aplikacja nie pyta dalej");
  fake.load(4);
  assert.equal(fake.status.dataset.state, "loading");
  fake.tick(4000);
  assert.ok(fake.requests() > before, "działający serwer jest pytany o brakujące części");
});

test("krótka przerwa, częściowa mapa i pozostałe warstwy czekają tak jak dotąd", t => {
  const short = monitorTiles(t, { stopWhenSilent: true });
  for (const index of [0, 1, 2, 3, 4]) short.fail(index);
  assert.equal(short.status.dataset.state, "loading");
  short.tick(5000);
  assert.ok(short.requests() > 0);
  assert.equal(short.status.dataset.state, "loading");

  const partial = monitorTiles(t, { stopWhenSilent: true });
  partial.load(0);
  const other = monitorTiles(t, {});
  for (const fake of [partial, other]) {
    fake.tick(10500);
    for (const index of [1, 2, 3, 4]) fake.fail(index);
    assert.equal(fake.status.dataset.state, "loading");
    fake.tick(30000);
    assert.equal(fake.status.dataset.state, "incomplete");
  }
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

test("powiat wrocławski idzie tą samą drogą do jednego raportu, z legendą 16 grup", async t => {
  const fake = await show(t, [parcel("022399_2.9999.1")], ["wroclawski"]);
  assert.equal(fake.city().length, 1);
  assert.match(fake.status(), /powiat wrocławski/);
  updateDzialkiState({ thematicLayers: { ...getDzialkiState().thematicLayers, ownership: true } });
  const [legend] = reportMapLegends(getDzialkiState(), "", ["ownership"], null, { city: "wroclawski", parcels: false });
  assert.equal(legend.label, "Mapa własności - powiat wrocławski");
  const text = JSON.stringify(legend);
  for (let group = 1; group <= 16; group += 1) assert.ok(text.includes(group + " - "), "grupa " + group);
});

test("raport działki z Białegostoku dostaje grupę z GIS miasta tylko przy dokładnym dopasowaniu", async () => {
  const id = "206101_1.0998.7/1";
  const geometry = { type: "Polygon", coordinates: [[[23.1, 53.1], [23.11, 53.1], [23.11, 53.11], [23.1, 53.11], [23.1, 53.1]]] };
  const egib = { id, group: "", groupDescription: "" };
  const answer = (number) => async () => Response.json({ type: "FeatureCollection", features: [
    { type: "Feature", geometry, properties: { obreb_gus: "206101_1.0998", numer_dz: number, grupa_rej: 4 } }] });
  const fail = async () => { throw new TypeError("fetch failed"); };
  assert.equal((await withBialystokGroup(egib, id, geometry, { fetchImpl: answer("7/1") })).group, "4");
  assert.equal(await withBialystokGroup(egib, id, geometry, { fetchImpl: answer("7/2") }), egib);
  assert.equal(await withBialystokGroup(egib, id, geometry, { fetchImpl: fail }), egib);
  const search = createSearchApi({ fetchImpl: async (url, options) => {
    if (url.startsWith("https://uldk.gugik.gov.pl/")) return new Response("0\n" + id + "|SRID=2180;POLYGON((778000 593000,778010 593000,778010 593010,778000 593010,778000 593000))");
    return url.startsWith("https://wms.gisbialystok.pl/") ? answer("7/1")(url, options) : new Response("<Atrybut Nazwa=\"Identyfikator działki\">" + id + "</Atrybut>");
  } });
  assert.equal((await search.egib(id, { mapGeometry: geometry })).group, "4", "wyszukiwanie przekazuje położenie w stopniach");
  const unused = async () => assert.fail("zbędne zapytanie");
  assert.equal(await withBialystokGroup(egib, "247701_1.9999.1", geometry, { fetchImpl: unused }), egib);
  const known = { ...egib, group: "7", groupDescription: "osoby fizyczne" };
  assert.equal(await withBialystokGroup(known, id, geometry, { fetchImpl: unused }), known);
});
