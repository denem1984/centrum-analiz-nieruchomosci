import { BASE_LAYER_OPTIONS, createBaseLayers } from "./map-basemaps.js";
import { mountImageryInfo } from "./imagery-control.js";
import { addDashboardIcon } from "../dashboard-icons.js";
import { mountArchiveStatus } from "./archive-status.js";

export function mountMapLayerPanel(container, map, L, { onBaseChange } = {}) {
  const document = container.ownerDocument;
  function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  const panel = element("details", "", container);
  panel.className = "shared-map-layer-panel";
  addDashboardIcon(element("summary", "Podkłady mapy", panel), "layers");
  panel.open = true;
  const selectLabel = element("label", "Podkład", panel);
  const select = element("select", "", selectLabel);
  for (const [id, { label }] of Object.entries(BASE_LAYER_OPTIONS)) {
    const option = element("option", label, select);
    option.value = id;
  }
  const yearLabel = element("label", "Stan na rok", panel);
  const year = element("select", "", yearLabel);
  for (let value = 2025; value >= 1995; value -= 1) {
    const option = element("option", String(value), year);
    option.value = String(value);
  }
  const description = element("p", "", panel);
  description.className = "map-basemap-description";
  const tileNotice = element("p", "", panel);
  tileNotice.className = "map-basemap-description";
  tileNotice.setAttribute("role", "status");
  const archiveStatus = mountArchiveStatus(panel);
  const imageryInfo = mountImageryInfo(panel);
  imageryInfo.attach(map);
  const bases = createBaseLayers(L);
  let current;
  function showTileError() {
    tileNotice.hidden = false;
    tileNotice.textContent = "Nie udało się wczytać wszystkich kafelków terenu.";
  }
  function clearTileError() {
    tileNotice.hidden = true;
    tileNotice.textContent = "";
  }
  function selectBase() {
    const id = select.value || "osm";
    const next = id === "archive" ? bases.archive(Number(year.value)) : bases[id];
    if (next === current) return;
    archiveStatus.select(id === "archive" ? next : null, map, Number(year.value));
    current?.off("tileerror", showTileError).off("loading", clearTileError).remove();
    clearTileError();
    if (id === "relief" || id === "elevation") next.on("tileerror", showTileError).on("loading", clearTileError);
    current = next.addTo(map);
    yearLabel.hidden = id !== "archive";
    description.textContent = BASE_LAYER_OPTIONS[id].description ?? "";
    description.hidden = !description.textContent;
    imageryInfo.select(id);
    onBaseChange?.(id, next);
  }
  select.addEventListener("change", selectBase);
  year.addEventListener("change", selectBase);
  selectBase();

  return () => {
    archiveStatus.cleanup();
    current?.off("tileerror", showTileError).off("loading", clearTileError).remove();
    imageryInfo.cleanup();
    panel.remove();
  };
}
