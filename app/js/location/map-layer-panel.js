import { BASE_LAYER_OPTIONS, createBaseLayers, createStartBaseLayers, START_BASE_LAYER_OPTIONS } from "./map-basemaps.js";
import { createParcelPanes } from "./map-view.js";
import { mountImageryInfo } from "./imagery-control.js";
import { mountEgibLayers } from "../modules/dzialki/egib-layers.js";
import { mountPlanningLayers } from "../modules/dzialki/planning-layers.js";
import { mountThematicLayers } from "../modules/dzialki/thematic-layers.js";
import { addDashboardIcon } from "../dashboard-icons.js";
import { mountArchiveStatus } from "./archive-status.js";

export function mountMapLayerPanel(container, map, L, { basemapsOnly = false, onBaseChange } = {}) {
  const document = container.ownerDocument;
  function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  function group(title, icon) {
    const details = element("details", "", panel);
    addDashboardIcon(element("summary", title, details), icon);
    return details;
  }

  const panel = element("details", "", container);
  panel.className = "shared-map-layer-panel";
  addDashboardIcon(element("summary", basemapsOnly ? "Podkłady mapy" : "Warstwy mapy", panel), "layers");
  const baseGroup = basemapsOnly ? panel : group("Podkłady mapowe", "layers");
  baseGroup.open = true;
  const selectLabel = element("label", "Podkład", baseGroup);
  const select = element("select", "", selectLabel);
  const catalog = basemapsOnly ? START_BASE_LAYER_OPTIONS : BASE_LAYER_OPTIONS;
  for (const [id, { label }] of Object.entries(catalog)) {
    const option = element("option", label, select);
    option.value = id;
  }
  const yearLabel = element("label", "Stan na rok", baseGroup);
  const year = element("select", "", yearLabel);
  for (let value = 2025; value >= 1995; value -= 1) {
    const option = element("option", String(value), year);
    option.value = String(value);
  }
  const archiveStatus = mountArchiveStatus(baseGroup);
  const imageryInfo = mountImageryInfo(baseGroup);
  imageryInfo.attach(map);
  const bases = basemapsOnly ? createStartBaseLayers(L) : createBaseLayers(L);
  let current;
  function selectBase() {
    const id = select.value || "osm";
    const next = id === "archive" ? bases.archive(Number(year.value)) : bases[id];
    if (next === current) return;
    archiveStatus.select(id === "archive" ? next : null, map, Number(year.value));
    current?.remove();
    current = next.addTo(map);
    yearLabel.hidden = id !== "archive";
    imageryInfo.select(id);
    onBaseChange?.(id, next);
  }
  select.addEventListener("change", selectBase);
  year.addEventListener("change", selectBase);
  selectBase();

  function cleanupBasemaps() {
    archiveStatus.cleanup();
    current?.remove();
    imageryInfo.cleanup();
    panel.remove();
  }
  if (basemapsOnly) return cleanupBasemaps;

  // Overlay visibility belongs to this map. Editing parcel selections remains in Działki.
  const state = {
    layerGroups: {}, egibLayers: {}, planningLayers: {}, thematicLayers: {},
    appearance: { outlineColor: "#2563eb" },
  };
  const options = {
    document, displayOnly: true,
    readState: () => state,
    writeState: (update) => Object.assign(state, update),
  };
  createParcelPanes(map);
  const egib = mountEgibLayers(panel, options);
  const planning = mountPlanningLayers(group("Planowanie przestrzenne", "plan"), options);
  const investments = group("Inwestycje i zagrożenia", "rcn");
  const infrastructure = group("Infrastruktura i własność", "infrastructure");
  const thematic = mountThematicLayers(investments, infrastructure, {
    ...options, onOwnershipChange: () => egib.refreshAppearance(),
  });
  for (const controller of [egib, planning, thematic]) controller.attach(map, L);
  return () => {
    for (const controller of [egib, planning, thematic]) controller.cleanup();
    cleanupBasemaps();
  };
}
