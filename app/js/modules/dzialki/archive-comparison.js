import { ARCHIVE_FIRST_YEAR, ARCHIVE_LAST_YEAR } from "../../location/map-basemaps.js";
import { mountArchiveStatus } from "../../location/archive-status.js";
import { createArchiveComparisonTiles } from "./archive-comparison-tiles.js";

const SIDES = [
  { id: "left", key: "leftYear", label: "Rok po lewej", retryLabel: "Wczytaj ponownie lewą stronę" },
  { id: "right", key: "rightYear", label: "Rok po prawej", retryLabel: "Wczytaj ponownie prawą stronę" },
];
const HANDLE_RADIUS = 20;

export function mountArchiveComparison(controls, mapFrame, mapNode, { settings, onChange, onSplit }) {
  const document = controls.ownerDocument;
  const tiles = createArchiveComparisonTiles(mapNode);
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
  };
  const label = node("label");
  label.className = "dzialki-radio-row";
  const toggle = node("input");
  toggle.type = "checkbox";
  toggle.id = "dzialki-archive-compare";
  toggle.checked = settings.enabled;
  label.append(toggle, node("span", "Porównaj dwa lata"));

  const fields = node("div");
  fields.className = "dzialki-archive-compare-fields";
  fields.hidden = !toggle.checked;
  fields.id = "dzialki-archive-compare-years";
  toggle.setAttribute("aria-controls", fields.id);
  toggle.addEventListener("change", () => {
    fields.hidden = !toggle.checked;
    onChange({ enabled: toggle.checked });
  });
  controls.append(label, fields);

  const overlay = node("div");
  overlay.className = "dzialki-archive-compare-map";
  overlay.hidden = true;
  const slider = node("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "1";
  slider.value = String(settings.split);
  slider.setAttribute("aria-label", "Separator porównania ortofotomap");
  const divider = node("div");
  divider.className = "dzialki-archive-compare-divider";
  divider.setAttribute("aria-hidden", "true");
  const handle = node("span", "↔");
  divider.append(handle);
  overlay.append(slider, divider);
  mapFrame.append(overlay);

  const sides = SIDES.map(({ id, key, label: text, retryLabel }) => {
    const group = node("div");
    const label = node("label");
    const select = node("select");
    select.id = "dzialki-archive-year-" + id;
    label.htmlFor = select.id;
    label.textContent = text;
    for (let year = ARCHIVE_LAST_YEAR; year >= ARCHIVE_FIRST_YEAR; year -= 1) {
      const option = node("option", String(year));
      option.value = String(year);
      select.append(option);
    }
    select.value = String(settings[key]);
    select.addEventListener("change", () => onChange({ [key]: Number(select.value) }));
    group.append(label, select);
    fields.append(group);
    const status = mountArchiveStatus(group, { retryLabel });
    const badge = node("span");
    badge.className = "dzialki-archive-compare-year " + id;
    badge.setAttribute("aria-hidden", "true");
    overlay.append(badge);
    return { id, key, badge, status, paneName: "dzialki-archive-" + id, layer: null, year: null };
  });

  let activeMap = null;
  const events = "move zoom resize";

  function updateClip() {
    const { x: width, y: height } = activeMap.getSize();
    const radius = Math.min(HANDLE_RADIUS, width / 2);
    const split = radius + (width - 2 * radius) * Number(slider.value) / 100;
    const origin = activeMap.containerPointToLayerPoint([0, 0]);
    const seam = origin.x + split;
    const bottom = origin.y + height;
    for (const { id, pane } of sides) {
      const left = id === "left" ? origin.x : seam;
      const right = id === "left" ? seam : origin.x + width;
      // Leaflet translates the map pane while panning. Clip in its local coordinates.
      pane.style.clipPath = `polygon(${left}px ${origin.y}px, ${right}px ${origin.y}px, ${right}px ${bottom}px, ${left}px ${bottom}px)`;
    }
    divider.style.left = split + "px";
    if (width > 0) {
      const ratio = split / width;
      mapNode.dataset.archiveSplit = String(ratio);
      tiles.updateView(activeMap.getZoom(), ratio);
    }
  }

  slider.addEventListener("input", () => {
    onSplit(Number(slider.value));
    if (activeMap) updateClip();
  });

  function show(map, createLayer, values) {
    if (!activeMap) {
      activeMap = map;
      for (const side of sides) {
        side.pane = map.getPane(side.paneName) ?? map.createPane(side.paneName);
        side.pane.dataset.archiveSide = side.id;
        side.pane.style.zIndex = "200";
        side.pane.style.pointerEvents = "none";
      }
      map.on(events, updateClip);
      overlay.hidden = false;
    }
    updateClip();
    for (const side of sides) {
      const year = values[side.key];
      if (side.year === year) continue;
      const layer = createLayer(year, side.paneName);
      layer.options.updateWhenIdle = true;
      layer.options.updateWhenZooming = false;
      layer.options.keepBuffer = 1;
      tiles.add(layer, side.id);
      side.status.select(layer, map, year, { retryMissing: () => tiles.retry(layer) });
      if (side.layer) {
        tiles.remove(side.layer);
        map.removeLayer(side.layer);
      }
      side.year = year;
      side.badge.textContent = String(year);
      side.layer = layer;
      map.addLayer(layer);
    }
  }

  function hide() {
    if (!activeMap) return;
    activeMap.off(events, updateClip);
    for (const side of sides) {
      side.status.select(null);
      if (side.layer) {
        tiles.remove(side.layer);
        activeMap.removeLayer(side.layer);
      }
      side.layer = null;
      side.year = null;
    }
    activeMap = null;
    overlay.hidden = true;
    delete mapNode.dataset.archiveSplit;
  }

  return { show, hide, isIncomplete: tiles.isIncomplete };
}
