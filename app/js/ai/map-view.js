import { captureReportMap } from "../modules/dzialki/report-snapshot.js";
import { MAP_IMAGE_LIMIT } from "./contract.js";

let savedStartView;

export function saveStartAiView(location, view, demo) {
  savedStartView = { key: JSON.stringify(location), view, demo };
}

export function readStartAiView(location, demo) {
  return location && savedStartView?.key === JSON.stringify(location) && savedStartView.demo === demo
    ? savedStartView.view : null;
}

export function clearStartAiView() {
  savedStartView = undefined;
}

export function describeViewport(map) {
  const bounds = map.getBounds();
  const corners = [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()];
  return "Powiększenie " + map.getZoom() + ". Zasięg widoku (S, W, N, E) " + corners.map((value) => value.toFixed(4)).join(", ") + ".";
}

export async function captureAiView(mapNode, signal, note) {
  const view = await captureReportMap(mapNode, signal, { maxSize: 1200, jpegQuality: 0.82 });
  const data = view.image.split(",")[1];
  if (!view.drawn || !data || data.length > MAP_IMAGE_LIMIT) {
    throw new Error("Nie udało się zapisać czytelnego widoku. Poczekaj na warstwy lub zmień podkład.");
  }
  return { map: { mime: "image/jpeg", data, baseTiles: view.baseTiles },
    mapNote: [...view.notices, note].filter(Boolean).join(" ").slice(0, 700) };
}
