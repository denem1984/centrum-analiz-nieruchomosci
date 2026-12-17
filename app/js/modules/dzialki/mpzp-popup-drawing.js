import { registeredMapUrl } from "./mpzp-municipal.js";
import { buildPlanningGetMapUrl, MPZP_WMS } from "./planning-services.js";

const WIDTH = 620, HEIGHT = 420;
const MERCATOR_RADIUS = 6378137;
const POINTS_PER_DEGREE = Math.PI / 180;
const SVG_NS = "http://www.w3.org/2000/svg";

export function mpzpDrawing(geometry, source = { endpoint: MPZP_WMS, layers: ["raster"], crs: "EPSG:3857" }) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.coordinates;
  if (!polygons?.length || !["Polygon", "MultiPolygon"].includes(geometry.type)) return null;
  const rings = polygons.flat();
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  const projected = source.crs === "EPSG:3857";
  const coordinates = [];
  for (const ring of rings) {
    const positions = [];
    for (const [lon, lat] of ring) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) >= 85 || Math.abs(lon) > 180) return null;
      const x = projected ? MERCATOR_RADIUS * lon * POINTS_PER_DEGREE : lon;
      const y = projected ? MERCATOR_RADIUS * Math.asinh(Math.tan(lat * POINTS_PER_DEGREE)) : lat;
      positions.push([x, y]);
      west = Math.min(west, x); east = Math.max(east, x);
      south = Math.min(south, y); north = Math.max(north, y);
    }
    if (positions.length < 4) return null;
    coordinates.push(positions);
  }
  if (!coordinates.length) return null;
  const centerX = (west + east) / 2, centerY = (south + north) / 2;
  const latitude = projected ? Math.atan(Math.sinh(centerY / MERCATOR_RADIUS)) : centerY * POINTS_PER_DEGREE;
  const latitudeScale = Math.cos(latitude);
  const xScale = projected ? 1 : latitudeScale;
  const minimum = projected ? 60 / latitudeScale : 60 / (MERCATOR_RADIUS * POINTS_PER_DEGREE);
  const halfY = Math.max(minimum, (north - south) * 0.85, (east - west) * xScale * HEIGHT / WIDTH * 0.85);
  const halfX = halfY * WIDTH / HEIGHT / xScale;
  const box = [centerX - halfX, centerY - halfY, centerX + halfX, centerY + halfY];
  const layers = source.layers.includes("app.RysunkiAktuPlanowania.MPZP") ? ["app.RysunkiAktuPlanowania.MPZP"] : source.layers;
  const url = registeredMapUrl({ ...source, layers }, buildPlanningGetMapUrl("mpzp", box, WIDTH, HEIGHT), box);
  const outline = coordinates.map(ring => ring.map(([x, y], i) => (i ? "L" : "M")
    + ((x - box[0]) / (halfX * 2) * WIDTH).toFixed(2) + " "
    + ((box[3] - y) / (halfY * 2) * HEIGHT).toFixed(2)).join(" ") + " Z").join(" ");
  return { url, outline };
}

export function renderMpzpDrawing(document, container, geometry, source, { fetchImpl = globalThis.fetch, signal } = {}) {
  const drawing = mpzpDrawing(geometry, source);
  if (!drawing) return;
  const details = document.createElement("details");
  details.className = "dzialki-mpzp-drawing";
  const title = document.createElement("summary");
  title.dataset.appOnly = "";
  title.textContent = "Pokaż rysunek planu z obrysem działki";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  details.append(title, status);
  let loading = false;
  let loaded = false;
  details.addEventListener("toggle", async () => {
    if (!details.open || loading || loaded || signal?.aborted) return;
    loading = true;
    status.textContent = "Wczytywanie rysunku…";
    try {
      const timeout = AbortSignal.timeout(12000);
      const response = await fetchImpl(drawing.url, { method: "GET", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (!response.ok) throw new Error("Błąd usługi rysunku.");
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement("canvas");
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      try {
        signal?.throwIfAborted();
        if (bitmap.width !== WIDTH || bitmap.height !== HEIGHT) throw new Error("Nieprawidłowy rozmiar rysunku.");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
        if (!pixels.some((value, i) => i % 4 === 3 && value)) {
          status.textContent = "Usługa zwróciła pusty obraz dla tego obszaru.";
          loaded = true;
          return;
        }
      } finally { bitmap.close(); }
      const view = document.createElement("div");
      view.className = "dzialki-mpzp-drawing-view";
      const image = document.createElement("img");
      image.width = WIDTH;
      image.height = HEIGHT;
      image.alt = "Rysunek planu miejscowego z niebieskim obrysem działki";
      image.src = canvas.toDataURL("image/png");
      await image.decode();
      signal?.throwIfAborted();
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 " + WIDTH + " " + HEIGHT);
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", drawing.outline);
      svg.append(path);
      view.append(image, svg);
      details.append(view);
      status.textContent = "";
      loaded = true;
    } catch {
      if (!signal?.aborted) status.textContent = "Nie udało się wczytać podglądu. Możesz otworzyć rysunek z linku do planu.";
    } finally { loading = false; }
  });
  container.append(details);
}
