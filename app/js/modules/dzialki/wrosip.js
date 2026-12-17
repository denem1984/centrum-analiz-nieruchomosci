import { pointInfoUrl } from "./mpzp-municipal.js";

const WROSIP = "https://serwis.wrosip.pl/gpservices/";
export const WROSIP_OWNERSHIP = WROSIP + "wroSIP_analiza_WMS/MapServer/WMSServer";
export const WROSIP_OWNERSHIP_LEGEND = WROSIP_OWNERSHIP + "?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetLegendGraphic&LAYER=0&FORMAT=image%2Fpng";
export const WROSIP_OWNERSHIP_CLASS = "dzialki-thematic-tile-ownership-wrosip";

export function wrosipCovers(teryt) {
  return /^0223\d{2}(?:_\d\.\d{4}\..+)?$/.test(teryt ?? "");
}

export function wrosipPlanInfoUrl(teryt, latlng) {
  if (!wrosipCovers(teryt)) return null;
  return pointInfoUrl(WROSIP + "wroSIP_MPZP_WMS/MapServer/WMSServer", "0", latlng);
}
