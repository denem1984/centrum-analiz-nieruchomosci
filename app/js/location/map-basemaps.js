import { createOrthoLayer, ESRI_ATTRIBUTION, ESRI_TILES, GUGIK_ATTRIBUTION, PHOTO_BASES } from "./imagery.js";

export const ARCHIVE_WMS_URL =
  "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime";

export const BASE_LAYER_OPTIONS = Object.freeze({
  osm: Object.freeze({
    label: "OpenStreetMap",
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
  }),
  high: Object.freeze({ label: PHOTO_BASES.high.label, attribution: GUGIK_ATTRIBUTION }),
  current: Object.freeze({ label: PHOTO_BASES.current.label, attribution: GUGIK_ATTRIBUTION }),
  esri: Object.freeze({
    label: PHOTO_BASES.esri.label,
    attribution: ESRI_ATTRIBUTION,
  }),
  archive: Object.freeze({
    label: "Ortofotomapa archiwalna – GUGiK",
    attribution: "© GUGiK — ortofotomapy archiwalne",
  }),
});

export function archiveTimeForYear(value) {
  const numericYear = Number(value);
  const year = Number.isFinite(numericYear)
    ? Math.max(1995, Math.min(2025, Math.round(numericYear)))
    : 1995;
  return year === 2025 ? "2025-11-01" : String(year) + "-12-01";
}

export function archiveWmsOptionsForYear(year) {
  return {
    layers: "Raster",
    styles: "default",
    version: "1.3.0",
    format: "image/png",
    transparent: true,
    time: archiveTimeForYear(year),
    maxZoom: 22,
  };
}

export function createBaseLayers(L) {
  if (!L?.tileLayer || typeof L.tileLayer.wms !== "function") {
    throw new Error("Leaflet nie udostępnia obsługi warstw kafelkowych.");
  }
  const common = { pane: "tilePane", maxZoom: 22, maxNativeZoom: 19 };
  return {
    osm: L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      { ...common, attribution: BASE_LAYER_OPTIONS.osm.attribution },
    ),
    esri: L.tileLayer(
      ESRI_TILES,
      { ...common, attribution: BASE_LAYER_OPTIONS.esri.attribution },
    ),
    high: createOrthoLayer(L, "high"),
    current: createOrthoLayer(L, "current"),
    archive: (year) => L.tileLayer.wms(ARCHIVE_WMS_URL, {
      pane: "tilePane",
      ...archiveWmsOptionsForYear(year),
      crs: L.CRS?.EPSG3857,
      attribution: BASE_LAYER_OPTIONS.archive.attribution,
    }),
  };
}
