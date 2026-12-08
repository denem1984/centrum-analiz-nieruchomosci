import { pointDistance } from "./map-tools.js";

export const NMT_URL = "https://services.gugik.gov.pl/nmt/";
export const SLOPE_LABEL = "Nachylenie terenu (%)";
export const SLOPE_CLASSES = [
  { upper: 2, label: "0–<2%", rgb: [45, 122, 191] },
  { upper: 5, label: "2–<5%", rgb: [67, 166, 115] },
  { upper: 10, label: "5–<10%", rgb: [230, 199, 61] },
  { upper: 20, label: "10–<20%", rgb: [233, 139, 54] },
  { upper: 35, label: "20–<35%", rgb: [206, 67, 71] },
  { upper: Infinity, label: "35% i więcej", rgb: [123, 61, 133] },
];
const PAGE_SIZE = 320;
const pointKey = ([east, north]) => Math.round(north) + " " + Math.round(east);

export function heightListUrl(points) {
  if (!points.length || points.length > PAGE_SIZE || points.some(point => point.length !== 2
      || point.some(value => !Number.isFinite(value) || value < 0 || value > 1_000_000))) {
    throw new TypeError("Nieprawidłowa lista punktów wysokościowych.");
  }
  return NMT_URL + "?" + new URLSearchParams({ request: "GetHByPointList", list: points.map(pointKey).join(",") });
}

function parseRawHeights(text, points) {
  const rows = new Map();
  for (const value of text.trim().split(",")) {
    const match = /^\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*$/.exec(value);
    if (!match) throw new Error("GUGiK zwrócił nieczytelne dane wysokościowe.");
    const [, north, east, height] = match;
    const z = Number(height);
    rows.set(pointKey([Number(east), Number(north)]), z < -50 || z > 3000 ? null : z);
  }
  return points.map(point => rows.get(pointKey(point)) ?? null);
}

// The service may represent missing elevations as zero. Keep a zero only
// when at least two distinct measured neighbours within 10 m support it.
function confirmZeroHeights(points, heights) {
  if (!heights.includes(0)) return heights;
  const measured = new Map();
  for (const [index, point] of points.entries()) {
    const z = heights[index];
    if (Number.isFinite(z) && z !== 0) measured.set(pointKey(point), [point, z]);
  }
  return heights.map((z, i) => {
    if (z !== 0) return z;
    let supportingPoints = 0;
    for (const [[east, north], height] of measured.values()) {
      if ((east - points[i][0]) ** 2 + (north - points[i][1]) ** 2 > 10 ** 2) continue;
      if (Math.abs(height) > 0.5) return null;
      supportingPoints++;
    }
    return supportingPoints >= 2 ? 0 : null;
  });
}

export function parseHeightList(text, points) {
  return confirmZeroHeights(points, parseRawHeights(text, points));
}

export async function fetchTerrainHeights(points, { signal, fetchImpl = globalThis.fetch } = {}) {
  const altogether = AbortSignal.any([signal, AbortSignal.timeout(30_000)].filter(Boolean));
  const unique = [...new Map(points.map(point => [pointKey(point), point])).values()];
  const heights = new Map();
  for (let i = 0; i < unique.length; i += PAGE_SIZE) {
    const batch = unique.slice(i, i + PAGE_SIZE);
    const url = heightListUrl(batch);
    let result;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetchImpl(url, { signal: AbortSignal.any([altogether, AbortSignal.timeout(9_000)]) });
        if (!response.ok) throw new Error("GUGiK nie zwrócił danych wysokościowych.");
        result = parseRawHeights(await response.text(), batch);
        if (result.some(height => height !== null && height !== 0)) break;
      } catch {
        altogether.throwIfAborted();
      }
    }
    for (const [index, point] of batch.entries()) heights.set(pointKey(point), result?.[index] ?? null);
  }
  altogether.throwIfAborted();
  const checked = confirmZeroHeights(unique, unique.map(point => heights.get(pointKey(point))));
  unique.forEach((point, index) => heights.set(pointKey(point), checked[index]));
  return points.map(point => heights.get(pointKey(point)));
}

export function profileSamples(vertices) {
  const lengths = vertices.slice(1).map((point, index) => pointDistance(vertices[index], point));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (!Number.isFinite(total) || total < 2) throw new Error("Narysuj linię o długości co najmniej 2 m.");
  if (total > 10_000 || vertices.length > 80) throw new Error("Narysuj krótszą linię (do 10 km i 80 punktów).");
  const step = Math.max(1, total / 180);
  const points = [{ ...vertices[0], distance: 0 }];
  let distance = 0;
  for (const [i, length] of lengths.entries()) {
    if (!length) continue;
    const a = vertices[i], b = vertices[i + 1], count = Math.ceil(length / step);
    for (let j = 1; j <= count; j++) {
      const t = j / count;
      points.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, distance: distance + length * t });
    }
    distance += length;
  }
  return points;
}

export function slopeGrid(corners) {
  const east = corners.map(point => point[0]), north = corners.map(point => point[1]);
  const step = Math.max(1, Math.ceil(Math.max(Math.max(...east) - Math.min(...east), Math.max(...north) - Math.min(...north)) / 44));
  const west = Math.floor(Math.min(...east) / step) * step - step;
  const top = Math.ceil(Math.max(...north) / step) * step + step;
  const cols = Math.ceil((Math.max(...east) - west) / step) + 2;
  const rows = Math.ceil((top - Math.min(...north)) / step) + 2;
  const points = Array.from({ length: cols * rows }, (_, i) => [west + i % cols * step, top - Math.floor(i / cols) * step]);
  return { west, top, cols, rows, step, points };
}

export function slopeColors({ cols, rows, step }, heights) {
  const colors = new Uint8ClampedArray(cols * rows * 4);
  let painted = 0;
  for (let row = 1; row < rows - 1; row++) {
    for (let col = 1; col < cols - 1; col++) {
      const i = row * cols + col;
      const [center, left, right, top, bottom] = [i, i - 1, i + 1, i - cols, i + cols].map(index => heights[index]);
      if (![center, left, right, top, bottom].every(Number.isFinite)) continue;
      const slope = 50 * Math.hypot(right - left, bottom - top) / step;
      colors.set([...SLOPE_CLASSES.find(entry => slope < entry.upper).rgb, 255], i * 4);
      painted++;
    }
  }
  return { colors, painted, total: (cols - 2) * (rows - 2) };
}
