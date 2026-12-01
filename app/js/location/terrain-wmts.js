import { loadPlanningProjection } from "../modules/dzialki/planning-projection.js";

const WMTS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WMTS/";
const TILE_SIZE = 256;
const SOURCE_SIZE = 512;
const SOURCE_WEST = 100000;
const SOURCE_NORTH = 850000;
const MATRICES = [
  [2116.6709, 1, 1], [1058.33545, 2, 2], [529.167725, 3, 3], [264.5838625, 6, 6],
  [132.29193125, 12, 11], [66.145965625, 23, 22], [26.45838625, 57, 54],
  [13.229193125, 114, 108], [6.6145965625, 228, 215], [2.645838625, 569, 536],
  [1.3229193125, 1137, 1071], [0.529167725, 2843, 2676], [0.2645838625, 5685, 5352],
];
const LAYERS = {
  relief: ["ShadedRelief", "Cieniowanie"],
  elevation: ["HypsometryAndShadedRelief", "HipsoCien"],
};

function tileUrl(id, level, row, column) {
  const [service, layer] = LAYERS[id];
  return WMTS + service + "?" + new URLSearchParams({
    SERVICE: "WMTS", REQUEST: "GetTile", VERSION: "1.0.0", LAYER: layer, STYLE: "default",
    FORMAT: "image/jpeg", TILEMATRIXSET: "EPSG:2180", TILEMATRIX: "EPSG:2180:" + level,
    TILEROW: row, TILECOL: column,
  });
}

function imageCache(document) {
  const images = new Map();
  return (url) => {
    if (images.has(url)) return images.get(url);
    const image = document.createElement("img");
    image.crossOrigin = "anonymous";
    const ready = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        image.removeAttribute("src");
        finish(new Error("Geoportal nie odpowiedział na żądanie kafelka terenu."));
      }, 12000);
      function finish(error) {
        clearTimeout(timeout);
        image.onload = image.onerror = null;
        if (error) reject(error);
        else resolve(image);
      }
      image.onload = () => finish();
      image.onerror = () => finish(new Error("Geoportal nie zwrócił kafelka terenu."));
    });
    image.src = url;
    images.set(url, ready);
    if (images.size > 64) images.delete(images.keys().next().value);
    ready.catch(() => { if (images.get(url) === ready) images.delete(url); });
    return ready;
  };
}

function nearestMatrix(resolution) {
  return MATRICES.reduce((best, [candidate], level) =>
    Math.abs(Math.log(candidate / resolution)) < Math.abs(Math.log(MATRICES[best][0] / resolution))
      ? level : best, 0);
}

// Each half is affine in the projected WMTS grid. Both halves share their diagonal
// and neighbouring output tiles share their projected edge, even at country scale.
function drawHalf(context, source, resolution, image, origin, horizontal, vertical, offset) {
  const a = (horizontal[0][0] - horizontal[1][0]) / TILE_SIZE;
  const b = (vertical[0][0] - vertical[1][0]) / TILE_SIZE;
  const c = (horizontal[0][1] - horizontal[1][1]) / TILE_SIZE;
  const d = (vertical[0][1] - vertical[1][1]) / TILE_SIZE;
  const det = a * d - b * c;
  const e = source[0] - origin[0], n = source[1] - origin[1];
  context.setTransform(d * resolution / det, -c * resolution / det,
    b * resolution / det, -a * resolution / det,
    offset + (d * e - b * n) / det, offset + (a * n - c * e) / det);
  context.drawImage(image, 0, 0);
}

export function createTerrainLayer(L, id, attribution) {
  const Layer = L.GridLayer.extend({
    createTile({ x, y, z }, done) {
      const document = this.getContainer().ownerDocument;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = TILE_SIZE;
      const loadImage = this.loadImage ??= imageCache(document);
      async function draw() {
        const project = await loadPlanningProjection(document, document.defaultView);
        function corner(dx, dy) {
          const { lng, lat } = L.CRS.EPSG3857.pointToLatLng(L.point(x * TILE_SIZE + dx, y * TILE_SIZE + dy), z);
          return project([lng, lat]);
        }
        const nw = corner(0, 0), ne = corner(TILE_SIZE, 0), sw = corner(0, TILE_SIZE), se = corner(TILE_SIZE, TILE_SIZE);
        const corners = [nw, ne, sw, se];
        const level = nearestMatrix(Math.hypot(ne[0] - nw[0], ne[1] - nw[1]) / TILE_SIZE);
        const [resolution, columns, rows] = MATRICES[level];
        const step = SOURCE_SIZE * resolution;
        const col = ([e]) => Math.floor((e - SOURCE_WEST) / step);
        const row = ([, n]) => Math.floor((SOURCE_NORTH - n) / step);
        const left = Math.max(0, Math.min(...corners.map(col)));
        const top = Math.max(0, Math.min(...corners.map(row)));
        const right = Math.min(columns - 1, Math.max(...corners.map(col)));
        const bottom = Math.min(rows - 1, Math.max(...corners.map(row)));
        const pending = [];
        for (let r = top; r <= bottom; r += 1) {
          for (let c = left; c <= right; c += 1) {
            pending.push(loadImage(tileUrl(id, level, r, c)).then((image) => ({
              image, x: (c - left) * SOURCE_SIZE, y: (r - top) * SOURCE_SIZE,
            })));
          }
        }
        const tiles = await Promise.all(pending);
        if (!tiles.length) return;
        // Join source tiles on their pixel grid before rotating to avoid hairline seams.
        const west = SOURCE_WEST + left * step, north = SOURCE_NORTH - top * step;
        const xs = corners.map(([e]) => (e - west) / resolution);
        const ys = corners.map(([, n]) => (north - n) / resolution);
        const cropX = Math.floor(Math.min(...xs)) - 1, cropY = Math.floor(Math.min(...ys)) - 1;
        const mosaic = document.createElement("canvas");
        mosaic.width = Math.ceil(Math.max(...xs)) - cropX + 1;
        mosaic.height = Math.ceil(Math.max(...ys)) - cropY + 1;
        const mosaicContext = mosaic.getContext("2d");
        for (const { image, x, y } of tiles) mosaicContext.drawImage(image, x - cropX, y - cropY, SOURCE_SIZE, SOURCE_SIZE);

        const context = canvas.getContext("2d");
        const source = [west + cropX * resolution, north - cropY * resolution];
        drawHalf(context, source, resolution, mosaic, nw, [ne, nw], [sw, nw], 0);
        context.resetTransform();
        context.beginPath();
        context.moveTo(TILE_SIZE, 0);
        context.lineTo(TILE_SIZE, TILE_SIZE);
        context.lineTo(0, TILE_SIZE);
        context.closePath();
        context.clip();
        drawHalf(context, source, resolution, mosaic, se, [se, sw], [se, ne], TILE_SIZE);
      }
      draw().then(() => done(null, canvas), (error) => done(error, canvas));
      return canvas;
    },
  });
  return new Layer({
    attribution, pane: "tilePane", minZoom: 5, maxNativeZoom: 19, maxZoom: 22, noWrap: true,
    bounds: [[48.8, 13.8], [55.2, 24.5]], updateWhenIdle: true, updateWhenZooming: false,
  });
}
