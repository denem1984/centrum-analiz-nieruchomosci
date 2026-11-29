import { createParcelPanes } from "../../location/map-view.js";
export { ARCHIVE_WMS_URL, BASE_LAYER_OPTIONS, archiveTimeForYear, archiveWmsOptionsForYear, createBaseLayers } from "../../location/map-basemaps.js";

export function createMap(L, container, view) {
  const map = L.map(container, {
    zoomControl: false,
    attributionControl: true,
    zoomSnap: 0.1,
    zoomDelta: 0.1,
    minZoom: 0,
    maxZoom: 22,
  });
  map.setView(view.center, view.zoom, { animate: false });
  createParcelPanes(map);
  if (L.control?.scale) {
    L.control.scale({ imperial: false, metric: true }).addTo(map);
  }
  return map;
}
