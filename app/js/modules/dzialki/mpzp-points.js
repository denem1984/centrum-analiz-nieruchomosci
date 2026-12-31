// Plan miejscowy w pięciu punktach dużej albo długiej działki, gdy gmina nie udostępnia granic planów.
import { geometryArea, parcelContainsPoint } from "./egib.js";
import { coversParcel, samePlan } from "./mpzp-parcel.js";
import { loadMpzp } from "./planning-services.js";

const LARGE = 10000, LONG = 200, EXTRA = 4;
// Serwery gmin blokują łącze po wielu zapytaniach. Ponad limit zostaje odczyt w jednym punkcie.
const LIMIT = 40, WINDOW = 600000;

function extent(geometry) {
  const points = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).flat(2);
  const side = (pick, axis) => points.reduce((value, point) => pick(value, point[axis]), points[0][axis]);
  return [side(Math.min, 0), side(Math.min, 1), side(Math.max, 0), side(Math.max, 1)];
}

// Rozpiętość działki w metrach. Wąska droga ma małą powierzchnię, ale może przechodzić przez kilka planów.
function span(geometry) {
  const [west, south, east, north] = extent(geometry);
  return Math.hypot((east - west) * Math.cos((south + north) * Math.PI / 360), north - south) * 111195;
}

// Punkty w połowie szerokości wąskiej działki, z dala od sąsiednich.
function middleLine(geometry, scale, size = 160) {
  const edges = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).flat().flatMap(ring => ring.slice(1).map((end, i) => [ring[i], end]));
  const box = extent(geometry);
  // Odcinki prostej (o stałej współrzędnej „axis”) leżące w działce.
  const cuts = (axis, value) => {
    const hits = edges.filter(([a, b]) => a[axis] > value !== b[axis] > value)
      .map(([a, b]) => a[1 - axis] + (value - a[axis]) * (b[1 - axis] - a[1 - axis]) / (b[axis] - a[axis])).sort((a, b) => a - b);
    return hits.flatMap((hit, i) => i % 2 ? [[hits[i - 1], hit]] : []);
  };
  const length = (axis, [from, to]) => (to - from) * (axis === 0 ? 1 : scale);
  return [0, 1].flatMap(axis => Array.from({ length: size }, (_, i) => box[axis] + (i + 0.5) * (box[axis + 2] - box[axis]) / size)
    .flatMap(value => cuts(axis, value).flatMap(cut => {
      const middle = (cut[0] + cut[1]) / 2, across = cuts(1 - axis, middle).find(([from, to]) => from <= value && value <= to);
      // Zostaje tylko przekrój w poprzek działki, a nie wzdłuż niej.
      return across && length(axis, cut) <= length(1 - axis, across) * 1.001 ? [axis === 0 ? { lng: value, lat: middle } : { lng: middle, lat: value }] : [];
    }))).filter(point => parcelContainsPoint(geometry, point));
}

// Punkty dzielą działkę na podobne części: każdy leży pośrodku swojej, a pierwszy jest już odczytany.
export function spreadPoints(geometry, { lng, lat }, count = EXTRA) {
  const scale = Math.cos(lat * Math.PI / 180), [west, south, east, north] = extent(geometry);
  let cells = [];
  for (const size of [40, 160]) {
    const inside = new Map();
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      const cell = { lng: west + (i + 0.5) * (east - west) / size, lat: south + (j + 0.5) * (north - south) / size };
      if (parcelContainsPoint(geometry, cell)) inside.set(i + "," + j, { ...cell, i, j });
    }
    const all = [...inside.values()];
    // Komórki przy granicy odpadają, bo mógłby się w nich odezwać plan sąsiedniej działki.
    const deep = all.filter(({ i, j }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => inside.has((i + a) + "," + (j + b))));
    cells = deep.length >= 40 ? deep : all;
    if (deep.length >= 40) break;
    const line = size === 40 ? middleLine(geometry, scale) : [];
    if (line.length >= 40) { cells = line; break; }
  }
  if (cells.length < count) return cells.map(({ lng, lat }) => ({ lng, lat }));
  const distance = (a, b) => ((a.lng - b.lng) * scale) ** 2 + (a.lat - b.lat) ** 2;
  const nearest = (list, place) => list.reduce((best, item) => distance(item, place) < distance(best, place) ? item : best);
  const chosen = [{ lng, lat }];
  while (chosen.length <= count) {
    const gap = cell => Math.min(...chosen.map(item => distance(item, cell)));
    chosen.push(cells.reduce((best, cell) => gap(cell) > gap(best) ? cell : best));
  }
  for (let round = 0; round < 6; round++) {
    const parts = chosen.map(() => []);
    for (const cell of cells) parts[chosen.indexOf(nearest(chosen, cell))].push(cell);
    for (let k = 1; k <= count; k++) {
      const part = parts[k], mean = axis => part.reduce((sum, cell) => sum + cell[axis], 0) / part.length;
      if (part.length) chosen[k] = nearest(part, { lng: mean("lng"), lat: mean("lat") });
    }
  }
  return chosen.slice(1).map(({ lng, lat }) => ({ lng, lat }));
}

// Spis usług i opis usługi gminy są takie same dla każdego punktu, więc wystarcza jedno zapytanie.
function sharedFetch(fetchImpl) {
  const kept = new Map();
  return async (url, options) => {
    if (!/\/eziudp\/|REQUEST=GetCapabilities/.test(url)) return fetchImpl(url, options);
    if (!kept.has(url)) {
      const response = await fetchImpl(url, options);
      kept.set(url, { status: response.status, body: await response.text() });
    }
    const { status, body } = kept.get(url);
    return new Response(body, { status });
  };
}

const title = plan => String(plan.tytul ?? "").trim().toLocaleLowerCase("pl");
const samePointPlan = (a, b) => samePlan(a, b) || !a.etap === !b.etap && title(a) === title(b) && (a.uchwala ?? "") === (b.uchwala ?? "") && (a.data ?? "") === (b.data ?? "");

// Plan z pierwszego punktu zachowuje swój opis. Pozostałe plany mają znacznik „innaCzesc”.
export function combinePoints(plans, reads) {
  const list = plans.map(plan => plan.etap ? plan : { ...plan, punkty: 1 });
  for (const read of reads) {
    const seen = new Set();
    for (const plan of read) {
      let same = list.filter(item => samePointPlan(item, plan));
      if (!same.length) {
        same = [{ ...plan, zone: "", innaCzesc: true, punkty: 0 }];
        list.push(same[0]);
      }
      for (const item of same) seen.add(item);
      if (plan.zone && !same.some(item => item.zone === plan.zone || item.inneStrefy?.includes(plan.zone))) same[0].inneStrefy = [...(same[0].inneStrefy ?? []), plan.zone];
    }
    for (const item of seen) if (item.punkty !== undefined) item.punkty += 1;
  }
  return list.map(item => item.punkty === undefined ? item : { ...item, punktow: reads.length + 1 });
}

const stores = new WeakMap();
// Punkty zastępują granice z Rejestru, ale nie usługę gminy, która akurat nie odpowiedziała.
// Zwraca null, gdy dodatkowe punkty nie są potrzebne albo żadnego nie udało się odczytać.
export async function loadParcelPoints({ geometry, point, parcelId, plans, detailsFailed, areas, signal, fetchImpl = globalThis.fetch }) {
  if (!geometry || !point || !areas || areas.complete || areas.failed && !areas.onlyRegister || detailsFailed) return null;
  if (coversParcel(areas.plans) || !(geometryArea(geometry) > LARGE || span(geometry) > LONG)) return null;
  if (!stores.has(fetchImpl)) stores.set(fetchImpl, { reads: new Map(), times: [] });
  const store = stores.get(fetchImpl), now = Date.now();
  let reads = store.reads.get(parcelId);
  if (!reads) {
    store.times = store.times.filter(time => now - time < WINDOW);
    if (store.times.length + EXTRA > LIMIT) return null;
    const options = { signal, fetchImpl: sharedFetch(fetchImpl), refusalsOf: fetchImpl, pointOnly: true, askRegister: areas.failed };
    let failures = 0;
    reads = [];
    // Po kolei, żeby nie obciążać serwera gminy.
    for (const place of spreadPoints(geometry, point)) {
      signal?.throwIfAborted();
      store.times.push(now);
      try {
        const read = await loadMpzp(place, parcelId, options);
        if (read.plans.length || !read.incomplete) reads.push(read.plans);
        else if (++failures === 2) break;
      } catch { signal?.throwIfAborted(); break; }
    }
    if (reads.length === EXTRA) store.reads.set(parcelId, reads);
  }
  return reads.length ? { plans: combinePoints(plans, reads), count: reads.length + 1, full: reads.length === EXTRA } : null;
}
