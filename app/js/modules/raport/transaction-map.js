import { OSM_TILES } from "../../location/map-basemaps.js";

const width = 768, height = 384, inset = 36, tileSize = 256;
const labelLimit = 12;

function project(lat, lon) {
  const radians = lat * Math.PI / 180;
  return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2];
}

export function transactionMapLayout(points, subjectPoint = null) {
  if (!points.length) return null;
  // Numery dostają najpierw punkty z największą liczbą transakcji.
  const projected = points.map(point => ({ ...point, coordinates: project(point.lat, point.lon) }))
    .sort((a, b) => b.count - a.count);
  const subjectAt = subjectPoint && project(...subjectPoint);
  let west = 1, east = 0, north = 1, south = 0;
  for (const [x, y] of [...projected.map(({ coordinates }) => coordinates), ...(subjectAt ? [subjectAt] : [])]) {
    west = Math.min(west, x); east = Math.max(east, x);
    north = Math.min(north, y); south = Math.max(south, y);
  }
  const maxWorld = Math.min((width - 2 * inset) / (east - west), (height - 2 * inset) / (south - north));
  const zoom = Math.max(0, Math.min(18, Math.floor(Math.log2(maxWorld / tileSize))));
  const world = tileSize * 2 ** zoom;
  const left = Math.round((west + east) / 2 * world - width / 2);
  const top = Math.round((north + south) / 2 * world - height / 2);
  const subject = subjectAt && { x: subjectAt[0] * world - left, y: subjectAt[1] * world - top };
  const positioned = [];
  const labels = [];
  for (const { coordinates: [x, y], ...point } of projected) {
    const marker = { ...point, x: x * world - left, y: y * world - top };
    if (marker.address && labels.length < labelLimit &&
        [...labels, ...(subject ? [subject] : [])].every(label => Math.hypot(label.x - marker.x, label.y - marker.y) >= 26)) {
      marker.number = labels.length + 1;
      labels.push(marker);
    }
    positioned.push(marker);
  }
  const tiles = [];
  for (let x = Math.floor(left / tileSize); x * tileSize < left + width; x += 1) {
    for (let y = Math.floor(top / tileSize); y * tileSize < top + height; y += 1) {
      tiles.push({ url: OSM_TILES.replace("{z}", zoom).replace("{x}", x).replace("{y}", y),
        x: x * tileSize - left, y: y * tileSize - top });
    }
  }
  return { width, height, tiles, subject, points: positioned, labels, named: positioned.filter(({ address }) => address).length };
}

const TILE_RETRY_MS = 600;

export async function loadTransactionBasemap(layout, signal) {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(4500)]);
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  async function read(tile) {
    const response = await fetch(tile.url, { signal: requestSignal });
    if (!response.ok) throw new Error("Brak kafelka podkładu.");
    return createImageBitmap(await response.blob());
  }
  try {
    await Promise.all(layout.tiles.map(async tile => {
      // Jeden nieudany kafelek nie może zabrać całego podkładu, więc pytamy o niego drugi raz.
      const bitmap = await read(tile).catch(async () => {
        await new Promise(resolve => setTimeout(resolve, TILE_RETRY_MS));
        requestSignal.throwIfAborted();
        return read(tile);
      });
      try { ctx.drawImage(bitmap, tile.x, tile.y, tileSize, tileSize); }
      finally { bitmap.close(); }
    }));
    return canvas.toDataURL("image/png");
  } catch {
    signal.throwIfAborted();
    return null;
  }
}
