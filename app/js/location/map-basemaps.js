import { createOrthoLayer, ESRI_ATTRIBUTION, ESRI_TILES, GUGIK_ATTRIBUTION, PHOTO_BASES } from "./imagery.js";
import { createTerrainLayer } from "./terrain-wmts.js";

export const ARCHIVE_WMS_URL =
  "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime";
export const ARCHIVE_HD_WMS_URL =
  "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime";
export const ARCHIVE_HD_FIRST_YEAR = 2012;
export const ARCHIVE_HD_MIN_ZOOM = 14;
export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const ARCHIVE_FIRST_YEAR = 1995;
export const ARCHIVE_LAST_YEAR = 2025;
const ESRI_MAPS = "https://server.arcgisonline.com/ArcGIS/rest/services/";
const TERRAIN_ATTRIBUTION = '© <a href="https://www.geoportal.gov.pl/pl/dane/numeryczny-model-terenu-nmt/" target="_blank" rel="noopener noreferrer">GUGiK — Numeryczny Model Terenu</a>';

export const BASE_LAYER_OPTIONS = Object.freeze({
  osm: Object.freeze({
    label: "OpenStreetMap",
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
  }),
  topographic: Object.freeze({
    label: "Mapa topograficzna – Esri",
    attribution: '© <a href="https://support.esri.com/en-us/knowledge-base/what-is-the-correct-way-to-cite-an-arcgis-online-basema-000012040" target="_blank" rel="noopener noreferrer">Esri i dostawcy danych</a>, © OpenStreetMap contributors',
  }),
  relief: Object.freeze({
    label: "Cieniowanie terenu – GUGiK",
    attribution: TERRAIN_ATTRIBUTION,
    description: "Cieniowanie uwidacznia skarpy, nasypy i zagłębienia. Podkład obejmuje obszar Polski.",
  }),
  elevation: Object.freeze({
    label: "Wysokość terenu z cieniowaniem – GUGiK",
    attribution: TERRAIN_ATTRIBUTION,
    description: "Hipsometria z cieniowaniem. Kolory oznaczają wysokość. Kierunek spadku widać od wzniesień ku obniżeniom.",
  }),
  high: Object.freeze({ label: PHOTO_BASES.high.label, attribution: GUGIK_ATTRIBUTION,
    description: "Do analizy zabudowy wybierz zdjęcia GUGiK o wysokiej rozdzielczości. Datę zdjęcia sprawdzisz w danych aktualności." }),
  current: Object.freeze({ label: PHOTO_BASES.current.label, attribution: GUGIK_ATTRIBUTION }),
  esri: Object.freeze({
    label: PHOTO_BASES.esri.label,
    attribution: ESRI_ATTRIBUTION,
    description: "Podkład poglądowy. Szczegółowość zdjęć zależy od miejsca i skali.",
  }),
  archive: Object.freeze({
    label: "Ortofotomapa archiwalna – GUGiK",
    attribution: "© GUGiK — ortofotomapy archiwalne",
  }),
});

export function archiveTimeForYear(value) {
  const numericYear = Number(value);
  const year = Number.isFinite(numericYear)
    ? Math.max(ARCHIVE_FIRST_YEAR, Math.min(ARCHIVE_LAST_YEAR, Math.round(numericYear)))
    : ARCHIVE_FIRST_YEAR;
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
      OSM_TILES,
      { ...common, attribution: BASE_LAYER_OPTIONS.osm.attribution },
    ),
    topographic: L.tileLayer(ESRI_MAPS + "World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
      ...common, attribution: BASE_LAYER_OPTIONS.topographic.attribution,
    }),
    relief: createTerrainLayer(L, "relief", TERRAIN_ATTRIBUTION),
    elevation: createTerrainLayer(L, "elevation", TERRAIN_ATTRIBUTION),
    high: createOrthoLayer(L, "high"),
    current: createOrthoLayer(L, "current"),
    esri: L.tileLayer(
      ESRI_TILES,
      { ...common, attribution: BASE_LAYER_OPTIONS.esri.attribution },
    ),
    archive: (year, pane = "tilePane") => L.tileLayer.wms(archiveUrlForYear(year), {
      pane,
      ...archiveWmsOptionsForYear(year),
      crs: L.CRS?.EPSG3857,
      attribution: BASE_LAYER_OPTIONS.archive.attribution,
    }),
  };
}
