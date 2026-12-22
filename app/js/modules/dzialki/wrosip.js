import { pointInfoUrl } from "./mpzp-municipal.js";

const WROSIP = "https://serwis.wrosip.pl/gpservices/";
export function wrosipCovers(teryt) {
  return /^0223\d{2}(?:_\d\.\d{4}\..+)?$/.test(teryt ?? "");
}

export function wrosipPlanInfoUrl(teryt, latlng) {
  if (!wrosipCovers(teryt)) return null;
  return pointInfoUrl(WROSIP + "wroSIP_MPZP_WMS/MapServer/WMSServer", "0", latlng);
}
