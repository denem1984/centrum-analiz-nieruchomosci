import { buildEgibGeometryUrl, interiorPoint, parcelContainsPoint, parseEgibGeometryText } from "../dzialki/egib.js";
import { loadPlanningProjection } from "../dzialki/planning-projection.js";
import { parseWktGeometry } from "../dzialki/search.js";
import { footprintArea, hasOtherBuildings, includesHome } from "./built-unit.js";

// Dane domu z transakcji: działka → budynki z ewidencji → powierzchnia zabudowy, położenie i kondygnacje
// z ewidencji albo z BDOT10k.
const BUILDINGS_URL = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza";
const TOPO_URL = "https://mapy.geoportal.gov.pl/wss/service/pub/guest/kompozycja_BDOT10k_WMS/MapServer/WMSServer";
// Domy, budynki gospodarcze, usługowe i produkcyjne.
const TOPO_LAYERS = "BudMJ,BudMW,BudGo,BudU,BudP1,BudP2";
const TIMEOUT_MS = 15_000;

const withParams = (url, params) => url + "?" + new URLSearchParams(params);

async function read(url, { fetchImpl, signal }) {
  for (let attempt = 0; ; attempt++) {
    try {
      const limit = AbortSignal.timeout(TIMEOUT_MS);
      const response = await fetchImpl(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const text = await response.text();
      if (/<(?:\w+:)?(?:ServiceException|ExceptionReport)\b/.test(text)) throw new Error("Usługa zwróciła błąd.");
      return text;
    } catch (error) {
      if (signal?.aborted || attempt) throw error;
    }
  }
}

const parcelIds = row => String(row.local_id ?? "").split(",").map(id => id.trim()).filter(Boolean);

function parcelUrl(id) {
  try { return buildEgibGeometryUrl(id); } catch { return null; }
}

function parcelGeometry(text) {
  try { return parseEgibGeometryText(text, parseWktGeometry); } catch { return null; }
}

function buildingsUrl(geometries) {
  const points = geometries.flatMap(({ type, coordinates }) => (type === "Polygon" ? [coordinates] : coordinates).flatMap(([ring]) => ring));
  const east = points.map(([x]) => x), north = points.map(([, y]) => y);
  const box = [Math.min(...north), Math.min(...east), Math.max(...north), Math.max(...east)].map(value => value.toFixed(1));
  return withParams(BUILDINGS_URL, { SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: "ms:budynki",
    COUNT: "500", BBOX: [...box, "urn:ogc:def:crs:EPSG::2180"].join(",") });
}

function floorsUrl([east, north]) {
  const box = [north - 5, east - 5, north + 5, east + 5].map(value => value.toFixed(2)).join(",");
  return withParams(TOPO_URL, { SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetFeatureInfo", LAYERS: TOPO_LAYERS,
    QUERY_LAYERS: TOPO_LAYERS, STYLES: ",".repeat(TOPO_LAYERS.split(",").length - 1), CRS: "EPSG:2180", BBOX: box, WIDTH: "101", HEIGHT: "101", I: "50", J: "50",
    FORMAT: "image/png", INFO_FORMAT: "text/html" });
}

function ringArea(ring) {
  const [x0, y0] = ring[0];
  let twice = 0;
  for (let i = 1; i < ring.length; i++) {
    twice += (ring[i - 1][0] - x0) * (ring[i][1] - y0) - (ring[i][0] - x0) * (ring[i - 1][1] - y0);
  }
  return Math.abs(twice) / 2;
}

const count = value => Number.parseInt(value, 10) > 0 ? Number.parseInt(value, 10) : null;

// Współrzędne w odpowiedzi mają kolejność północ, wschód; dalej używamy wschód, północ jak w obrysie działki.
export function parseBuildings(xml) {
  return [...xml.matchAll(/<ms:budynki[ >][\s\S]*?<\/ms:budynki>/g)].map(([feature]) => {
    const field = name => feature.match(new RegExp("<ms:" + name + ">\\s*([^<]*?)\\s*<"))?.[1] ?? "";
    const coordinates = [...feature.matchAll(/<gml:Polygon[ >][\s\S]*?<\/gml:Polygon>/g)].map(([polygon]) =>
      [...polygon.matchAll(/<gml:posList[^>]*>([^<]+)</g)].map(([, list]) => {
        const values = list.trim().split(/\s+/).map(Number);
        return Array.from({ length: values.length >> 1 }, (_, i) => [values[2 * i + 1], values[2 * i]]);
      })).filter(rings => rings[0]?.length > 3);
    return { type: field("RODZAJ"), floors: count(field("KONDYGNACJE_NADZIEMNE")), geometry: { type: "MultiPolygon", coordinates },
      area: coordinates.reduce((sum, [outer, ...holes]) => sum + ringArea(outer) - holes.reduce((total, hole) => total + ringArea(hole), 0), 0) };
  }).filter(({ area }) => area > 0);
}

export function parseTopoFloors(html) {
  return count(html.replace(/<[^>]+>/g, " ").match(/(?:^|\s)liczbaKondygnacji\s+(\d+)/)?.[1]);
}

// Małe garaże i budynki gospodarcze nie mają własnego wpisu w BDOT10k.
const isOutbuilding = ({ type, area }) => ["t", "i", "g", "s"].includes(type) && area < 100;

const insideAny = (parcels, [x, y]) => parcels.some(parcel => parcelContainsPoint(parcel, { lng: x, lat: y }));
const placedBuildings = buildings => buildings.map(building => ({ ...building, point: interiorPoint(building.geometry) }))
  .filter(({ point }) => point);

// Budynki transakcji: stojące na działce, a gdy powierzchnia się nie zgadza, także zachodzące na nią od sąsiada.
// Dobieramy je tylko wtedy, gdy dokładnie jeden zestaw ma liczbę budynków i powierzchnię z transakcji.
export function matchBuildings(buildings, parcels, expected, amount) {
  const inside = point => insideAny(parcels, point);
  const total = list => list.reduce((sum, { area }) => sum + area, 0);
  const placed = placedBuildings(buildings);
  const own = placed.filter(({ point }) => inside(point));
  if (own.length && Math.abs(total(own) - expected) <= Math.max(1, expected * 0.01)) return own;
  const shared = placed.filter(({ point, geometry }) => !inside(point) && geometry.coordinates.some(([ring]) =>
    ring.some(([x, y]) => inside([x + (point[0] - x) * 0.1, y + (point[1] - y) * 0.1]))));
  if (!shared.length || shared.length > 8) return null;
  const sets = Array.from({ length: 2 ** shared.length - 1 }, (_, i) => [...own, ...shared.filter((_, bit) => (i + 1) >> bit & 1)])
    .filter(list => list.length === amount && Math.abs(total(list) - expected) <= 0.5);
  return sets.length === 1 ? sets[0] : null;
}

// Budynki, które tworzą powierzchnię porównawczą. Przy domu z garażem lub budynkiem gospodarczym jest to sam dom.
function comparedBuildings(row, buildings, parcels) {
  const expected = footprintArea(row), amount = Number(row.building_count), mixed = hasOtherBuildings(row);
  const matched = expected && matchBuildings(buildings, parcels, expected, amount);
  if (expected && !mixed) return matched;
  const own = matched || placedBuildings(buildings).filter(({ point }) => insideAny(parcels, point));
  const complete = own.length === amount && (matched || !expected);
  if (!includesHome(row)) return complete ? own : null;
  const houses = own.filter(({ type }) => type === "m");
  if (houses.length && complete) return houses;
  // Garaż mógł przybyć lub zniknąć, ale jedyny budynek mieszkalny na działce to sprzedany dom.
  return houses.length === 1 && (!expected || houses[0].area <= expected * 1.01) ? houses : null;
}

async function wgs84(point) {
  try {
    const [lon, lat] = (await loadPlanningProjection(undefined, undefined, { inverse: true }))(point);
    return { lat, lon };
  } catch { return {}; }
}

// Zwraca null, gdy ewidencja nie zna działki. Czego nie da się ustalić, zostaje puste. Błąd usługi zgłasza wyjątkiem.
export async function transactionHouse(row, { fetchImpl = globalThis.fetch, signal, locate = wgs84 } = {}) {
  const urls = parcelIds(row).map(parcelUrl).filter(Boolean);
  if (!urls.length) return null;
  const options = { fetchImpl, signal };
  const parcels = (await Promise.all(urls.map(url => read(url, options)))).map(parcelGeometry).filter(Boolean);
  if (!parcels.length) return null;
  const buildings = comparedBuildings(row, parseBuildings(await read(buildingsUrl(parcels), options)), parcels);
  const point = buildings?.[0]?.point ?? interiorPoint(parcels[0]);
  const place = row.lat == null && point ? await locate(point) : {};
  if (!buildings?.length) return { ...place, footprint: null, floors: null };
  const area = buildings.reduce((sum, building) => sum + building.area, 0);
  const floors = await Promise.all(buildings.map(async building => building.floors
    ?? (isOutbuilding(building) ? 1 : parseTopoFloors(await read(floorsUrl(building.point), options)))));
  return { ...place, footprint: Math.round(area * 100) / 100, floors: floors.some(value => !value) ? null
    : Math.round(buildings.reduce((sum, building, i) => sum + building.area * floors[i], 0) / area * 100) / 100 };
}

const square = (x, y, half) => ({ type: "Polygon", coordinates: [[[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half], [x - half, y - half]]] });

// Dom analizowany: jedyny budynek mieszkalny na działce albo budynek w punkcie adresowym. Gdy nie ma pewności, zwraca null.
// Dane pochodzą z tych samych źródeł co dane transakcji, więc obie strony porównania są liczone jednakowo.
export async function subjectHouse({ parcel, point }, { fetchImpl = globalThis.fetch, signal, project } = {}) {
  const options = { fetchImpl, signal };
  let houses;
  if (point?.role === "parcel") {
    const url = parcelUrl(parcel?.id), geometry = url && parcelGeometry(await read(url, options));
    if (!geometry) return null;
    houses = placedBuildings(parseBuildings(await read(buildingsUrl([geometry]), options)))
      .filter(building => building.type === "m" && insideAny([geometry], building.point));
  } else if (point?.role === "address") {
    const [x, y] = (project ?? await loadPlanningProjection())([point.lon, point.lat]);
    const around = placedBuildings(parseBuildings(await read(buildingsUrl([square(x, y, 12)]), options))).filter(({ type }) => type === "m");
    const hit = around.filter(({ geometry }) => parcelContainsPoint(geometry, { lng: x, lat: y }));
    houses = hit.length ? hit : around;
  }
  if (houses?.length !== 1) return null;
  const [house] = houses;
  return { footprint: Math.round(house.area * 100) / 100, floors: house.floors ?? parseTopoFloors(await read(floorsUrl(house.point), options)) };
}

// Powierzchnia zabudowy budynku mieszkalnego, w którym leży lokal, albo null.
export async function premisesBuilding({ lat, lon }, { fetchImpl = globalThis.fetch, signal, project } = {}) {
  const [x, y] = (project ?? await loadPlanningProjection())([lon, lat]);
  const building = parseBuildings(await read(buildingsUrl([square(x, y, 1)]), { fetchImpl, signal }))
    .find(({ type, geometry }) => type === "m" && parcelContainsPoint(geometry, { lng: x, lat: y }));
  return { building: building?.area ?? null };
}

// Raport Word i plik XLSX czekają na koniec uzupełniania, ale nie na usługę, która nie odpowiada.
// Zwraca, czy trzeba było czekać, albo null, gdy w tym czasie zmieniły się dane.
export async function waitForFloors(queue, { needed = () => true, isCurrent = () => true, onWait = () => {}, stepMs = 250 } = {}) {
  let waited = false;
  while (needed() && queue.running && !queue.stopped) {
    waited = true;
    onWait();
    await new Promise(resolve => setTimeout(resolve, stepMs));
    if (!isCurrent()) return null;
  }
  return waited;
}

// Kolejka: najwyżej kilka transakcji naraz, każda tylko raz. Po serii błędów usługi pobieranie się zatrzymuje,
// a brakujące pozycje są ponawiane co minutę, najwyżej pięć razy na jedno wyszukiwanie.
export function createFloorsQueue({ keyOf, load, onProgress = () => {}, onDone = () => {}, signal, parallel = 4, maxErrors = 6,
  retryMs = 60_000, maxRetries = 5 }) {
  const found = new Map(), failed = new Set(), busy = new Set();
  let wanted = [], waiting = [], workers = 0, errors = 0;
  let timer = null, retries = 0, foundBefore = 0;
  const known = key => found.has(key) || failed.has(key);

  async function work() {
    while (waiting.length && !signal?.aborted) {
      const row = waiting.shift(), key = keyOf(row);
      if (known(key) || busy.has(key)) continue;
      busy.add(key);
      try {
        found.set(key, await load(row));
        errors = 0;
      } catch {
        failed.add(key);
        if (++errors >= maxErrors) waiting = [];
      }
      busy.delete(key);
      if (!signal?.aborted) onProgress();
    }
    workers--;
    if (workers || signal?.aborted) return;
    planRetry();
    // Nieudane ponowienie nic nie zmienia w tabeli, więc wystarczy odświeżyć komunikat.
    if (retries && found.size === foundBefore) onProgress();
    else onDone();
  }

  function cancelRetry() {
    clearTimeout(timer);
    timer = null;
  }

  function planRetry() {
    if (!wanted.some(row => !found.has(keyOf(row)))) cancelRetry();
    else if (!workers && !signal?.aborted && retries < maxRetries) timer ??= setTimeout(startRetry, retryMs);
  }

  function startRetry() {
    timer = null;
    if (signal?.aborted) return;
    retries++;
    foundBefore = found.size;
    failed.clear();
    errors = 0;
    fill(wanted);
    onProgress();
  }

  // Nowa lista zastępuje poprzednią, więc po zmianie filtrów nie pobieramy zbędnych danych.
  function fill(rows) {
    wanted = rows;
    waiting = errors >= maxErrors ? [] : rows.filter(row => !known(keyOf(row)) && !busy.has(keyOf(row)));
    while (workers < Math.min(parallel, waiting.length)) {
      workers++;
      queueMicrotask(work);
    }
    planRetry();
  }

  signal?.addEventListener("abort", cancelRetry, { once: true });

  return {
    found, known,
    get running() { return workers > 0; },
    get stopped() { return errors >= maxErrors; },
    get retrying() { return timer !== null; },
    set: fill,
    // Nowe wyszukiwanie zaczyna liczenie prób od początku.
    retry() {
      cancelRetry();
      retries = 0;
      failed.clear();
      errors = 0;
    },
  };
}
