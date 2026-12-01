import { createOrthoLayer, ESRI_ATTRIBUTION, ESRI_TILES, GUGIK_ATTRIBUTION, PHOTO_BASES } from "./imagery.js";

export const ARCHIVE_WMS_URL =
  "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime";
export const ARCHIVE_HD_WMS_URL =
  "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime";
export const ARCHIVE_HD_FIRST_YEAR = 2012;
export const ARCHIVE_HD_MIN_ZOOM = 14;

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

const ESRI_MAPS = "https://server.arcgisonline.com/ArcGIS/rest/services/";
export const START_BASE_LAYER_OPTIONS = Object.freeze({
  osm: BASE_LAYER_OPTIONS.osm,
  topographic: {
    label: "Mapa topograficzna – Esri",
    attribution: '© <a href="https://support.esri.com/en-us/knowledge-base/what-is-the-correct-way-to-cite-an-arcgis-online-basema-000012040" target="_blank" rel="noopener noreferrer">Esri i dostawcy danych</a>, © OpenStreetMap contributors',
  },
  gray: {
    label: "Mapa jasnoszara – Esri",
    attribution: "© Esri, HERE, Garmin, OpenStreetMap contributors i społeczność GIS",
  },
  high: BASE_LAYER_OPTIONS.high,
  current: BASE_LAYER_OPTIONS.current,
  esri: BASE_LAYER_OPTIONS.esri,
  archive: BASE_LAYER_OPTIONS.archive,
});

export function createStartBaseLayers(L) {
  const bases = createBaseLayers(L);
  const tiles = (service, options) => L.tileLayer(ESRI_MAPS + service + "/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 22, maxNativeZoom: 19, ...options,
  });
  return {
    ...bases,
    topographic: tiles("World_Topo_Map", { attribution: START_BASE_LAYER_OPTIONS.topographic.attribution }),
    gray: L.layerGroup([
      tiles("Canvas/World_Light_Gray_Base", { attribution: START_BASE_LAYER_OPTIONS.gray.attribution }),
      tiles("Canvas/World_Light_Gray_Reference", { zIndex: 2 }),
    ]),
  };
}

export function archiveTimeForYear(value) {
  const numericYear = Number(value);
  const year = Number.isFinite(numericYear)
    ? Math.max(1995, Math.min(2025, Math.round(numericYear)))
    : 1995;
  return year === 2025 ? "2025-11-01" : String(year) + "-12-01";
}

export function archiveUrlForYear(year) {
  return Number(archiveTimeForYear(year).slice(0, 4)) >= ARCHIVE_HD_FIRST_YEAR
    ? ARCHIVE_HD_WMS_URL
    : ARCHIVE_WMS_URL;
}

export function archiveWmsOptionsForYear(year) {
  const high = archiveUrlForYear(year) === ARCHIVE_HD_WMS_URL;
  return {
    layers: high ? "Image" : "Raster",
    styles: "default",
    version: "1.3.0",
    format: "image/png",
    transparent: true,
    time: archiveTimeForYear(year),
    ...(high && { minZoom: ARCHIVE_HD_MIN_ZOOM }),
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
    archive: (year) => L.tileLayer.wms(archiveUrlForYear(year), {
      pane: "tilePane",
      ...archiveWmsOptionsForYear(year),
      crs: L.CRS?.EPSG3857,
      attribution: BASE_LAYER_OPTIONS.archive.attribution,
    }),
  };
}
