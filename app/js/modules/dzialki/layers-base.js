import { createParcelPanes } from "../../location/map-view.js";
import { enablePreciseMapZoom, MAP_ZOOM_OPTIONS, MAP_ZOOM_STEP } from "../../location/map-zoom.js";
export { ARCHIVE_WMS_URL, BASE_LAYER_OPTIONS, archiveTimeForYear, archiveWmsOptionsForYear, createBaseLayers } from "../../location/map-basemaps.js";

export function createMap(L, container, view) {
  const map = L.map(container, {
    ...MAP_ZOOM_OPTIONS,
    zoomControl: false,
    attributionControl: true,
    zoomDelta: MAP_ZOOM_STEP,
    minZoom: 0,
  });
  map.setView(view.center, view.zoom, { animate: false });
  enablePreciseMapZoom(map);
  createParcelPanes(map);
  if (L.control?.scale) {
    L.control.scale({ imperial: false, metric: true }).addTo(map);
  }
  return map;
}
