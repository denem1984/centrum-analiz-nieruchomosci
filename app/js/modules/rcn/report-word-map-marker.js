import { findRcnMap, MAP_SIZE, numericValue } from "./report-word-map-legend.js";

const SIZE = 15;
export const MARKER_COLOR = "111827";
const ZOOMS = [[0.004, 17], [0.009, 16], [0.018, 15], [0.04, 14], [0.09, 13]];

function globalPixel([lat, lon], zoom) {
  const sin = Math.sin(lat * Math.PI / 180), scale = 256 * 2 ** zoom;
  return [(lon + 180) / 360 * scale, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale];
}

// Odtwarza kadr mapy z _osm_static_map_image w rcn-web-app: środek to średnia punktów, powiększenie zależy od ich rozrzutu.
export function mapPixel(records, polygon, point) {
  const points = records.map(({ lat, lon }) => [numericValue(lat), numericValue(lon)]).filter(pair => pair.every(Number.isFinite));
  if (!points.length) return null;
  for (const pair of (polygon ?? "").split(/[|;]/).filter(Boolean)) points.push(pair.split(",").map(Number));
  const lats = points.map(([lat]) => lat), lons = points.map(([, lon]) => lon);
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const span = values => values.reduce((max, value) => Math.max(max, value), -Infinity) - values.reduce((min, value) => Math.min(min, value), Infinity);
  const spread = Math.max(span(lats), span(lons));
  const zoom = ZOOMS.find(([limit]) => spread < limit)?.[1] ?? 12;
  const centre = globalPixel([mean(lats), mean(lons)], zoom), target = globalPixel(point, zoom);
  const x = target[0] - centre[0] + MAP_SIZE.width / 2, y = target[1] - centre[1] + MAP_SIZE.height / 2;
  return x >= SIZE && y >= SIZE && x <= MAP_SIZE.width - SIZE && y <= MAP_SIZE.height - SIZE ? { x, y } : null;
}

async function drawMarker(png, { x, y }, window) {
  const image = await window.createImageBitmap(new Blob([png], { type: "image/png" }));
  const canvas = Object.assign(window.document.createElement("canvas"), { width: image.width, height: image.height });
  const ink = canvas.getContext("2d");
  ink.drawImage(image, 0, 0);
  image.close();
  ink.beginPath();
  for (const [dx, dy] of [[0, -SIZE], [SIZE, 0], [0, SIZE], [-SIZE, 0]]) ink.lineTo(x + dx, y + dy);
  ink.closePath();
  Object.assign(ink, { lineJoin: "round", strokeStyle: "#ffffff", lineWidth: 6, fillStyle: "#" + MARKER_COLOR });
  ink.stroke();
  ink.fill();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

// Romb w miejscu nieruchomości. Poza kadrem mapy nie ma czego zaznaczyć.
export async function markSubjectOnMap(body, records, polygon, point, cfb, archive, window) {
  const map = findRcnMap(body, cfb, archive, window);
  const at = map?.type === "osm" && mapPixel(records, polygon, point);
  if (!at) return false;
  const bytes = await drawMarker(new Uint8Array(map.part.content), at, window);
  map.part.content = bytes;
  map.part.size = bytes.length;
  return true;
}
