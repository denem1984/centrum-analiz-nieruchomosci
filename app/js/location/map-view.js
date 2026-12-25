export const POLAND_VIEW = Object.freeze({ center: [52.1, 19.25], zoom: 6 });
const locationZoom = { area: 11, place: 13, street: 16, address: 17, parcel: 17 };

export function locationMapView(point, fallbackZoom = 16) {
  return point && { center: [point.lat, point.lon], zoom: locationZoom[point.role] ?? fallbackZoom };
}

export function createParcelPanes(map) {
  for (const [name, zIndex] of [["rwdz", 420], ["ownership", 425], ["parcels", 430],
    ["buildings", 435], ["outline", 438], ["selection", 440], ["kiut", 445], ["labels", 450]]) {
    const id = "dzialki-" + name + "-pane";
    const pane = map.getPane?.(id) ?? map.createPane?.(id);
    if (!pane) continue;
    pane.style.zIndex = String(zIndex);
    if (name === "labels") pane.style.pointerEvents = "none";
  }
}
