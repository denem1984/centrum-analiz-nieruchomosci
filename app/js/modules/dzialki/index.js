import { checkBackend, getBackendStatus } from "../../health.js";
import { contextStore } from "../../context.js";
import { combinedReport, parcelReport } from "../../location/combined-report.js";
import { mountImageryInfo } from "../../location/imagery-control.js";
import { mountArchiveStatus } from "../../location/archive-status.js";
import { ARCHIVE_FIRST_YEAR, ARCHIVE_LAST_YEAR } from "../../location/map-basemaps.js";
import { mountArchiveComparison } from "./archive-comparison.js";
import { attachTileRetry, resolveTileRetryConfig } from "./tile-retry.js";
import { createBaseLayers, createMap, BASE_LAYER_OPTIONS } from "./layers-base.js";
import { loadLeaflet } from "./leaflet-loader.js";
import { getDzialkiState, selectionsAtLocation, updateDzialkiState } from "./state.js";
import { mountParcelSearch } from "./search-ui.js";
import { mountParcelListImport } from "./parcel-list-import.js";
import { countVisibleKiegTiles, EGiB_MIN_ZOOM, mountEgibLayers, SHOW_ALL_PARCELS } from "./egib-layers.js";
import { mountPlanningLayers, MPZP_SYMBOLS_HELP } from "./planning-layers.js";
import { mountThematicLayers } from "./thematic-layers.js";
import { locationMapView } from "../../location/map-view.js";
import { MAP_ZOOM_STEP } from "../../location/map-zoom.js";
import { mountParcelAppearance } from "./appearance-tools.js";
import { mountMapTools } from "./map-tools.js";
import { mountTerrainPanel } from "./terrain-panel.js";
import { mountParcelPdf } from "./report-ui.js";
import { EGiB_LABELS, reportMapLayers } from "./report-data.js";
import { reportTileState } from "./report-readiness.js";
import { mountLoadingIndicator } from "./loading-indicator.js";
import { createParcelAreas } from "./parcel-areas.js";
import { fitOpenMapPopup } from "../../location/map-popup.js";
import { addDashboardIcon } from "../../dashboard-icons.js";

// Pobrane działki zostają w pamięci także po przejściu do innej zakładki, do odświeżenia strony.
const parcelAreas = createParcelAreas(), ownershipAreas = createParcelAreas();

const STATUS_LABELS = Object.freeze({
  idle: "Nie sprawdzono",
  waking: "Usługa się budzi",
  ready: "Dostępna",
  error: "Brak odpowiedzi",
});

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function addStatus(statusNode, status) {
  const label = STATUS_LABELS[status?.state] ?? "Nieznany stan";
  const wait = status?.state === "waking" ? " · oczekiwanie: " + status.waitSeconds + " s" : "";
  statusNode.textContent = "Stan usługi Działki: " + label + wait;
  statusNode.dataset.state = status?.state ?? "idle";
}

function pointKey(point) {
  return point ? JSON.stringify([point.lat, point.lon]) : null;
}

function retryIsVisible(event, layer, map) {
  if (!map.hasLayer(layer)) return false;
  const coords = event?.coords;
  if (!coords || !layer._tiles) return true;
  const key = typeof layer._tileCoordsToKey === "function"
    ? layer._tileCoordsToKey(coords)
    : String(coords.x) + ":" + String(coords.y) + ":" + String(coords.z);
  const record = layer._tiles[key];
  return record ? record.current !== false : true;
}

// Moduł odłożony poza ekran do końca zapisu widoku mapy lub danych działki.
let background = null;

function moveToBackground({ root, key, task, dispose, unmount }) {
  const host = element("div", undefined, "dzialki-background");
  host.inert = true;
  host.setAttribute("aria-hidden", "true");
  // Mapa zachowuje rozmiar, więc zapisany obraz jest taki jak na ekranie.
  host.style.width = root.getBoundingClientRect().width + "px";
  document.body.append(host);
  host.append(root);
  const parked = { host, root, key, unmount, dispose() { background = null; host.remove(); dispose(); } };
  background = parked;
  const finish = () => { if (background === parked) parked.dispose(); };
  task.then(finish, finish);
}

export function mountDzialki(container, ctx = {}) {
  const key = JSON.stringify([contextStore.get(), Boolean(ctx.startDemo)]);
  if (background) {
    const { host, root, unmount } = background;
    if (background.key === key) {
      background = null;
      container.append(root);
      host.remove();
      return unmount;
    }
    background.dispose();
  }
  let disposed = false;
  let map = null;
  let leaflet = null;
  let activeLayer = null;
  let egibLayerController = null;
  let planningLayerController = null;
  let thematicLayerController = null;
  let mapTools = null;
  let terrain = null;
  let parcelPdf = null;
  let parcelSummary = null;
  let loadingIndicator = null;
  let mapMoving = false;
  let mapResizeObserver = null;
  let pendingSearchSelection = null;
  let retryController = null;
  let baseFailedTileCount = 0;
  let kiegFailedTileCount = 0;
  let retryButton = null;
  let unmountSearch = () => {};
  let unsubscribeHealth = () => {};

  function updateRetryAvailability() {
    if (retryButton) retryButton.disabled = baseFailedTileCount + kiegFailedTileCount === 0;
  }
  const root = element("section", undefined, "dzialki-module");
  root.dataset.module = "dzialki";
  root.setAttribute("aria-labelledby", "dzialki-title");

  const header = element("header", undefined, "dashboard-heading dzialki-header");
  const title = element("h2", dzialkiModule.label);
  title.id = "dzialki-title";
  header.append(title);
  if (ctx.startDemo) header.append(element("p", "Podgląd przykładowy. Mapa wyświetla obrys działki ze Startu."));
  const backendStatus = element("p", "", "dzialki-service-status");
  backendStatus.setAttribute("role", "status");
  backendStatus.setAttribute("aria-live", "polite");
  header.append(backendStatus);
  root.append(header);

  const layout = element("div", undefined, "dzialki-layout");
  layout.dataset.mapFloats = "";
  // Panel nad mapą można zwinąć do samego nagłówka.
  function floatPanel(panel, side, label, icon) {
    panel.dataset.mapFloat = side;
    const toggle = element("button", undefined, "dzialki-float-toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "true");
    toggle.append(element("span", label));
    addDashboardIcon(toggle, icon);
    const arrow = element("span", "⌄", "dzialki-layer-chevron");
    arrow.setAttribute("aria-hidden", "true");
    toggle.append(arrow);
    toggle.addEventListener("click", () => {
      const collapse = panel.dataset.collapsed === undefined;
      if (collapse) panel.dataset.collapsed = "";
      else delete panel.dataset.collapsed;
      toggle.setAttribute("aria-expanded", String(!collapse));
    });
    panel.append(toggle);
  }
  const controls = element("aside", undefined, "dzialki-float dzialki-controls");
  controls.setAttribute("aria-label", "Ustawienia mapy Działki");
  controls.setAttribute("tabindex", "0");
  floatPanel(controls, "left", "Wyszukiwanie i warstwy", "layers");
  const facts = element("aside", undefined, "dzialki-float dzialki-facts");
  facts.setAttribute("aria-label", "Dane działki i raport");
  facts.setAttribute("tabindex", "0");
  floatPanel(facts, "right", "Działka i raport", "raport");
  const searchArea = element("section", undefined, "dzialki-search-area");
  searchArea.setAttribute("aria-label", "Wyszukiwanie i raport działki");
  controls.append(searchArea);

  function showSelectedParcel(selection) {
    if (!selection) return;
    if (!map || !egibLayerController) {
      pendingSearchSelection = selection;
      return;
    }
    const selectionLayer = egibLayerController.addSearchSelection(selection);
    if (!selectionLayer) return;
    const center = map.getCenter();
    if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
      updateDzialkiState({
        selectedParcel: selection,
        center: [center.lat, center.lng],
        zoom: Math.max(16, map.getZoom()),
      });
    } else {
      updateDzialkiState({ selectedParcel: selection });
    }
  }

  unmountSearch = mountParcelSearch(searchArea, {
    ...ctx,
    reportContainer: facts,
    selectAddressParcel: !ctx.startDemo && ctx.location?.kind === "adres" && ctx.location.point?.role === "address"
      ? () => {
        if (!map || mapTools?.isMeasuring()) return;
        const { lat, lon: lng } = ctx.location.point;
        map.setView([lat, lng], Math.max(17, map.getZoom()), { animate: false });
        return egibLayerController.setSelectionAt({ lat, lng }, true);
      } : null,
    api: ctx.startDemo ? {
      parcel: async (district, number) => (await import("../../location/start-demo.js")).demoParcel(district, number),
    } : undefined,
    onSelect: (selection) => { showSelectedParcel(selection); parcelPdf?.refresh(); },
    onEgib: (selection) => { egibLayerController?.updateSearchSelection(selection); parcelPdf?.refresh(); },
    onReport: (selection) => {
      parcelSummary = parcelReport(ctx.location, selection, ctx.startDemo);
      if (!parcelPdf?.hasDraft()) combinedReport.save(ctx.location, "dzialki", parcelSummary);
    },
  });

  const mapLayersPanel = element("section", undefined, "dzialki-map-layers");
  mapLayersPanel.setAttribute("aria-labelledby", "dzialki-map-layers-heading");
  const layersHeading = element("h3", "Warstwy mapy", "dashboard-section-title");
  addDashboardIcon(layersHeading, "layers");
  layersHeading.id = "dzialki-map-layers-heading";
  mapLayersPanel.append(layersHeading);

  function createGroup(id, label, iconName, open) {
    const details = element("details", undefined, "dzialki-layer-group");
    details.dataset.layerGroup = id;
    details.open = open;
    const summary = element("summary", undefined, "dzialki-layer-group-summary");
    summary.append(element("span", label));
    addDashboardIcon(summary, iconName);
    const arrow = element("span", "⌄", "dzialki-layer-chevron");
    arrow.setAttribute("aria-hidden", "true");
    summary.append(arrow);
    const body = element("div", undefined, "dzialki-layer-group-body");
    details.append(summary, body);
    details.addEventListener("toggle", () => {
      const state = getDzialkiState().layerGroups;
      updateDzialkiState({ layerGroups: { ...state, [id]: details.open } });
    });
    return { details, body };
  }

  const groups = getDzialkiState().layerGroups;
  const baseGroup = createGroup("base", "Podkłady mapowe", "layers", groups.base);
  mapLayersPanel.append(baseGroup.details);
  const baseFieldset = element("fieldset", undefined, "dzialki-base-options");
  const baseLegend = element("legend", "Wybierz jeden podkład");
  baseFieldset.append(baseLegend);
  const baseInputs = new Map();
  for (const id of Object.keys(BASE_LAYER_OPTIONS)) {
    const row = element("label", undefined, "dzialki-radio-row");
    const input = element("input");
    input.type = "radio";
    input.name = "dzialki-base-layer";
    input.value = id;
    input.dataset.baseLayer = id;
    input.checked = id === getDzialkiState().baseLayer;
    const text = element("span", BASE_LAYER_OPTIONS[id].label);
    row.append(input, text);
    baseFieldset.append(row);
    baseInputs.set(id, input);
  }
  baseGroup.body.append(baseFieldset);
  const baseDescription = element("p", BASE_LAYER_OPTIONS[getDzialkiState().baseLayer].description, "dzialki-help");
  baseDescription.hidden = !baseDescription.textContent;
  baseGroup.body.append(baseDescription);
  const imageryInfo = ctx.startDemo ? null : mountImageryInfo(baseGroup.body);

  const archiveControls = element("div", undefined, "dzialki-archive-controls");
  const comparisonFields = element("div");
  const singleArchive = element("div");
  archiveControls.append(comparisonFields, singleArchive);
  const yearLabel = element("label", undefined, "dzialki-year-label");
  yearLabel.htmlFor = "dzialki-year";
  yearLabel.append(element("span", "Stan na rok"));
  const yearValue = element("output", String(getDzialkiState().year));
  yearValue.htmlFor = "dzialki-year";
  yearLabel.append(yearValue);
  const yearInput = element("input");
  yearInput.id = "dzialki-year";
  yearInput.type = "range";
  yearInput.min = String(ARCHIVE_FIRST_YEAR);
  yearInput.max = String(ARCHIVE_LAST_YEAR);
  yearInput.step = "1";
  yearInput.value = String(getDzialkiState().year);
  yearInput.setAttribute("aria-label", "Stan na rok");
  singleArchive.append(yearLabel, yearInput);
  archiveControls.append(element(
    "p",
    "Archiwum HD od 2012 r. Wcześniejsze lata korzystają z archiwum standardowego.",
    "dzialki-help",
  ));
  const archiveStatus = mountArchiveStatus(singleArchive, { allowRetry: false });
  baseGroup.body.append(archiveControls);

  function extendMapPopup(content,event,selection) {
    const planning = planningLayerController?.extendPopup(content,event,selection) ?? content;
    return thematicLayerController?.extendPopup(planning,event,selection) ?? planning;
  }
  function popupOpened(popup) {
    planningLayerController?.onPopupOpen(popup);
    thematicLayerController?.onPopupOpen(popup);
  }
  egibLayerController = mountEgibLayers(mapLayersPanel, {
    parcelAreas,
    demo: ctx.startDemo,
    isMapInteractionBlocked: () => mapTools?.isMeasuring(),
    extendPopup: extendMapPopup,
    onPopupOpen: popupOpened,
    getBackendStatus: ctx.getBackendStatus ?? getBackendStatus,
    checkBackend: ctx.checkBackend ?? checkBackend,
    subscribeBackendStatus: ctx.subscribeBackendStatus,
    onKiegTileStats(stats) {
      kiegFailedTileCount = (Number(stats?.parcels?.finalUnloaded) || 0)
        + (Number(stats?.buildings?.finalUnloaded) || 0);
      updateRetryAvailability();
    },
  });

  const planningGroup = createGroup("planning", "Planowanie przestrzenne", "plan", groups.planning);
  mapLayersPanel.append(planningGroup.details);
  planningLayerController = mountPlanningLayers(planningGroup.body, {
    isMapInteractionBlocked: () => mapTools?.isMeasuring(),
    onLayerChange: () => egibLayerController.refreshAppearance(),
    hasAdditionalPopup: () => thematicLayerController?.hasPopup(),
    extendStandalonePopup: extendMapPopup,
    onPopupOpen: popupOpened,
    getBackendStatus: ctx.getBackendStatus ?? getBackendStatus,
    checkBackend: ctx.checkBackend ?? checkBackend,
    subscribeBackendStatus: ctx.subscribeBackendStatus,
  });

  const investmentGroup = createGroup("investments","Inwestycje i zagrożenia","rcn",groups.investments);
  const infrastructureGroup = createGroup("infrastructure","Infrastruktura i własność","infrastructure",groups.infrastructure);
  mapLayersPanel.append(investmentGroup.details,infrastructureGroup.details);
  thematicLayerController = mountThematicLayers(investmentGroup.body,infrastructureGroup.body,{
    ownershipAreas,
    onOwnershipChange: () => egibLayerController.refreshAppearance(),
    getBackendStatus:ctx.getBackendStatus ?? getBackendStatus,
    checkBackend:ctx.checkBackend ?? checkBackend,
    subscribeBackendStatus:ctx.subscribeBackendStatus,
  });

  if (!ctx.startDemo) {
    const terrainGroup = createGroup("terrain", "Nachylenie i profil terenu", "measure", groups.terrain);
    mapLayersPanel.append(terrainGroup.details);
    terrain = mountTerrainPanel(terrainGroup.body, {
      startDrawing: () => mapTools.startProfile(),
      clearDrawing: () => mapTools.clearProfile(),
    });
  }
  const toolsGroup=createGroup("tools","Wygląd i narzędzia działek","filters",groups.tools);
  mapLayersPanel.append(toolsGroup.details);
  mountParcelAppearance(toolsGroup.body,{
    onAppearance:()=>egibLayerController.refreshAppearance(),
    onClear:()=>egibLayerController.clearSelections(),
  });

  const zoomGroup = element("section", undefined, "dzialki-zoom-controls");
  zoomGroup.setAttribute("aria-label", "Przybliżenie mapy");
  zoomGroup.append(element("h3", "Przybliżenie"));
  const zoomRow = element("div", undefined, "dzialki-zoom-row");
  const zoomOut = element("button", "−");
  zoomOut.type = "button";
  zoomOut.setAttribute("aria-label", "Pomniejsz mapę");
  const zoomInput = element("input");
  zoomInput.type = "range";
  zoomInput.min = "0";
  zoomInput.max = "22";
  zoomInput.step = String(MAP_ZOOM_STEP);
  zoomInput.value = String(getDzialkiState().zoom);
  zoomInput.setAttribute("aria-label", "Przybliżenie mapy");
  const zoomIn = element("button", "+");
  zoomIn.type = "button";
  zoomIn.setAttribute("aria-label", "Powiększ mapę");
  const zoomValue = element("output", Number(getDzialkiState().zoom).toFixed(1));
  zoomRow.append(zoomOut, zoomInput, zoomIn, zoomValue);
  zoomGroup.append(zoomRow);
  mapLayersPanel.append(zoomGroup);

  const retryStatus = element("p", "Niezaładowane kafelki: 0", "dzialki-tile-status");
  retryStatus.setAttribute("role", "status");
  retryStatus.setAttribute("aria-live", "polite");
  const exhaustedTileStatus = element("p", "", "dzialki-tile-exhausted-status");
  exhaustedTileStatus.setAttribute("role", "status");
  exhaustedTileStatus.setAttribute("aria-live", "polite");
  exhaustedTileStatus.hidden = true;
  retryButton = element("button", "Spróbuj ponownie", "dzialki-retry-button");
  retryButton.type = "button";
  retryButton.disabled = true;
  retryButton.addEventListener("click", () => {
    retryController?.retryVisible();
    egibLayerController?.retryFailedTiles();
  });
  mapLayersPanel.append(retryStatus, exhaustedTileStatus, retryButton);
  controls.append(mapLayersPanel);

  const mapFrame = element("div", undefined, "dzialki-map-frame");
  const mapViewport = element("div", undefined, "dzialki-map-viewport");
  const mapContainer = element("div", undefined, "dzialki-map");
  mapContainer.dataset.dzialkiMap = "";
  mapContainer.setAttribute("role", "region");
  mapContainer.setAttribute("aria-label", "Mapa Działki");
  mapContainer.setAttribute("aria-keyshortcuts", "Enter");
  mapContainer.setAttribute("aria-description", "Enter pokazuje informacje w środku widoku.");
  mapViewport.append(mapContainer);
  mapFrame.append(mapViewport);
  const mapStatus = element("p", "Ładowanie lokalnej mapy…", "dzialki-map-status");
  mapStatus.setAttribute("role", "status");
  mapStatus.setAttribute("aria-live", "polite");
  mapViewport.append(mapStatus);
  const archiveComparison = ctx.startDemo ? null : mountArchiveComparison(comparisonFields, mapViewport, mapContainer, {
    settings: getDzialkiState().archiveComparison,
    onChange(archiveComparison) {
      updateDzialkiState({ archiveComparison });
      renderBaseLayer();
    },
    onSplit(split) {
      updateDzialkiState({ archiveComparison: { split } });
    },
  });
  function readLayerStates() {
    if (ctx.startDemo) return [];
    const state = getDzialkiState();
    const layers = archiveComparison?.getReportStates() ?? [];
    if (activeLayer) {
      const label = reportMapLayers(state)[0];
      const stats = countVisibleKiegTiles([activeLayer], map);
      const loading = activeLayer.isLoading?.() || retryController?.getStats().pending > 0;
      layers.push(reportTileState(label, stats, loading));
    }
    const egib = egibLayerController.getReportCoverage();
    if (egib.truncated) layers.push({ label: "Działki (EGiB)", state: "incomplete", detail: "mapa obejmuje ich za dużo. " + SHOW_ALL_PARCELS });
    if (state.egibLayers.numbers) {
      layers.push(map.getZoom() < EGiB_MIN_ZOOM
        ? { label: EGiB_LABELS.numbers, state: "incomplete", detail: "zwiększ przybliżenie, aby wczytać numery." }
        : { label: EGiB_LABELS.numbers, state: egib.labels, failed: egib.labels === "error", detail: "brak danych wektorowych EGiB dla tego widoku." });
    }
    for (const id of ["parcels", "buildings"]) {
      if (state.egibLayers[id]) layers.push(reportTileState(EGiB_LABELS[id], egib[id], egib.rastersPending));
    }
    for (const status of mapLayersPanel.querySelectorAll("[data-report-layer]")) {
      if (status.dataset.state === "inactive") continue;
      layers.push({ label: status.dataset.reportLayer, state: status.dataset.state, detail: status.textContent,
        failed: status.dataset.state === "error" || status.dataset.total !== undefined });
    }
    return layers;
  }
  loadingIndicator = mountLoadingIndicator(mapViewport, {
    read() {
      if (!map || !mapStatus.hidden || ctx.startDemo) return null;
      const layers = readLayerStates();
      // Z daleka część warstw z założenia nic nie rysuje, a w ruchu warstwy czekają na zatrzymanie mapy.
      if (mapMoving || map.getZoom() < EGiB_MIN_ZOOM) for (const layer of layers) layer.failed = false;
      if (egibLayerController.isReadingParcel()) layers.unshift({ label: "dane działki", state: "loading" });
      const drawing = mapContainer.querySelector(".leaflet-popup details:not([hidden]) [data-loading]");
      if (drawing) layers.push({ label: drawing.dataset.loading, state: "loading" });
      return layers;
    },
    retry() {
      for (const button of mapLayersPanel.querySelectorAll(
        ".dzialki-retry-button, .dzialki-egib-retry, .dzialki-planning-retry, .dzialki-thematic-retry")) {
        if (!button.hidden && !button.disabled) button.click();
      }
    },
  });
  parcelPdf = mountParcelPdf(facts, {
    mapViewport,
    onDraft(appendix) {
      if (!appendix) {
        if (parcelSummary) combinedReport.save(ctx.location, "dzialki", parcelSummary);
        else combinedReport.remove(ctx.location, "dzialki");
        return;
      }
      combinedReport.save(ctx.location, "dzialki", {
        state: "ready", appendix,
        facts: [["Działki w załączniku", appendix.parcels.length], ["Zapisane widoki mapy", appendix.snapshots.length]],
        notices: [...new Set([...appendix.parcels, ...appendix.snapshots].flatMap(item => item.notices ?? []))],
      });
    },
    getMapNode: () => map && mapStatus.hidden ? mapContainer : null,
    planningHelp: MPZP_SYMBOLS_HELP,
    getViewKey() {
      const { lat, lng } = map.getCenter();
      const size = map.getSize();
      const state = getDzialkiState();
      return JSON.stringify([lat, lng, map.getZoom(), size.x, size.y, mapContainer.dataset.archiveSplit,
        reportMapLayers(state), state.thematicLayers.ownership, state.selectedMapParcels.map(item => item.parcel.id), state.appearance]);
    },
    getLayerStates: readLayerStates,
  });
  const parcelImport = !ctx.startDemo ? mountParcelListImport(searchArea, {
    addList: parcelPdf.addParcelList,
    lookupSelection(id) {
      const state = getDzialkiState();
      return state.selectedMapParcels.find(item => item.parcel.id === id)
        ?? (state.selectedParcel?.parcel.id === id ? state.selectedParcel : null);
    },
    select: selection => egibLayerController.addSelected(selection),
    fitSelection: ids => egibLayerController.fitSelections(ids),
    isReady: () => Boolean(map && mapStatus.hidden),
  }) : null;
  mapTools = mountMapTools(toolsGroup.body, {
    menuContainer: mapFrame,
    resultContainer: mapFrame,
    onChange: (measurement) => updateDzialkiState({ measurement }),
    onProfile: (points) => terrain?.loadProfile(points),
    onProfileClear: () => terrain?.removeProfile(),
    onSelection: (point, select) => egibLayerController.setSelectionAt(point, select),
    onAddParcel: (point) => parcelPdf.addParcel({ point }),
    onAddSnapshot: () => parcelPdf.addSnapshot(),
    onStart: () => {
      egibLayerController.cancelMapInteraction();
      planningLayerController.cancelMapInteraction();
      map?.closePopup?.();
    },
  });
  layout.append(controls, mapFrame, facts);
  root.append(layout);
  container.append(root);

  const initialStatus = typeof ctx.getBackendStatus === "function"
    ? ctx.getBackendStatus("Dzialki")
    : getBackendStatus("Dzialki");
  addStatus(backendStatus, initialStatus);
  if (typeof ctx.subscribeBackendStatus === "function") {
    unsubscribeHealth = ctx.subscribeBackendStatus("Dzialki", (status) => {
      if (!disposed) addStatus(backendStatus, status);
    });
  }

  updateDzialkiState({ selectedMapParcels: selectionsAtLocation(getDzialkiState().selectedMapParcels, contextStore.get()) });
  const saved = getDzialkiState();
  const point = contextStore.get().point ?? null;
  const currentPointKey = pointKey(point);
  const applyNewPoint = point && currentPointKey !== saved.appliedPoint;
  let view = applyNewPoint
    ? locationMapView(point, Math.max(16, saved.zoom))
    : { center: saved.center, zoom: saved.zoom };
  // Mapa, której nikt nie przesunął, po powrocie do zakładki też ma stać w wybranym miejscu.
  if (applyNewPoint) updateDzialkiState({ appliedPoint: currentPointKey, ...view });

  function setTileCount(count) {
    baseFailedTileCount = Math.max(0, Number(count) || 0);
    retryStatus.textContent = "Niezaładowane kafelki: " + count;
    updateRetryAvailability();
  }

  function setTileStats(stats) {
    if (typeof window !== "undefined") window.__DZIALKI_TILE_STATS__ = stats;
    const failed = Math.max(0, Number(stats?.finalUnloaded) || 0);
    exhaustedTileStatus.textContent = failed > 0
      ? "Kafelki bez obrazu po ponowieniu (" + failed + "). Spróbuj ponownie później lub zmień podkład."
      : "";
    exhaustedTileStatus.hidden = failed === 0;
  }

  function detachRetry() {
    retryController?.cancel();
    retryController = null;
    setTileCount(0);
  }

  function attachRetry(layer) {
    retryController = attachTileRetry(layer, {
      ...resolveTileRetryConfig(typeof window === "undefined" ? undefined : window.__DZIALKI_TILE_RETRY__),
      onCount: setTileCount,
      onStats: setTileStats,
      isVisible: (event, target) => retryIsVisible(event, target, map),
    });
  }

  let baseLayers;
  let selectedBase = saved.baseLayer;

  function renderBaseLayer() {
    const state = getDzialkiState();
    const isArchive = selectedBase === "archive";
    const compare = archiveComparison && isArchive && state.archiveComparison.enabled;
    singleArchive.hidden = Boolean(compare);
    if (!map || !baseLayers) return;
    if (activeLayer) {
      detachRetry();
      map.removeLayer(activeLayer);
      activeLayer = null;
    }
    if (compare) {
      archiveStatus.select(null);
      archiveComparison.show(map, baseLayers.archive, state.archiveComparison);
      return;
    }
    archiveComparison?.hide();
    if (ctx.startDemo) {
      activeLayer = leaflet.layerGroup();
    } else {
      activeLayer = isArchive ? baseLayers.archive(state.year) : baseLayers[selectedBase];
    }
    archiveStatus.select(isArchive && !ctx.startDemo ? activeLayer : null, map, state.year);
    map.addLayer(activeLayer);
    if (!ctx.startDemo) attachRetry(activeLayer);
  }

  function selectBase(id) {
    if (!Object.hasOwn(BASE_LAYER_OPTIONS, id) || id === selectedBase) return;
    selectedBase = id;
    updateDzialkiState({ baseLayer: id });
    for (const [baseId, input] of baseInputs) input.checked = baseId === id;
    baseDescription.textContent = BASE_LAYER_OPTIONS[id].description ?? "";
    baseDescription.hidden = !baseDescription.textContent;
    archiveControls.hidden = id !== "archive";
    imageryInfo?.select(id);
    renderBaseLayer();
  }

  if (ctx.startDemo) {
    for (const group of [baseGroup, planningGroup, investmentGroup, infrastructureGroup]) group.details.hidden = true;
  }
  for (const [id, input] of baseInputs) {
    input.addEventListener("change", () => {
      if (input.checked) selectBase(id);
    });
  }
  archiveControls.hidden = selectedBase !== "archive";
  yearInput.addEventListener("input", () => {
    const year = Math.max(ARCHIVE_FIRST_YEAR, Math.min(ARCHIVE_LAST_YEAR, Number(yearInput.value) || ARCHIVE_FIRST_YEAR));
    yearValue.textContent = String(year);
  });
  yearInput.addEventListener("change", () => {
    const year = Math.max(ARCHIVE_FIRST_YEAR, Math.min(ARCHIVE_LAST_YEAR, Math.round(Number(yearInput.value) || ARCHIVE_FIRST_YEAR)));
    yearInput.value = String(year);
    yearValue.textContent = String(year);
    updateDzialkiState({ year });
    if (selectedBase === "archive") renderBaseLayer();
  });

  const syncZoom = () => {
    if (!map) return;
    const zoom = Math.max(0, Math.min(22, map.getZoom()));
    zoomInput.value = String(zoom);
    zoomValue.textContent = zoom.toFixed(1);
    updateDzialkiState({ zoom });
  };
  zoomInput.addEventListener("input", () => {
    const zoom = Math.max(0, Math.min(22, Number(zoomInput.value)));
    if (map) map.setZoom(zoom, { animate: false });
    else {
      view = { ...view, zoom };
      updateDzialkiState({ zoom });
    }
    zoomValue.textContent = zoom.toFixed(1);
  });
  zoomOut.addEventListener("click", () => map?.zoomOut(MAP_ZOOM_STEP, { animate: false }));
  zoomIn.addEventListener("click", () => map?.zoomIn(MAP_ZOOM_STEP, { animate: false }));

  void loadLeaflet().then((L) => {
    if (disposed) return;
    try {
      leaflet = L;
      map = createMap(L, mapContainer, view);
      imageryInfo?.attach(map);
      imageryInfo?.select(selectedBase);
      fitOpenMapPopup(map, { resizable: true });
      if (typeof globalThis.ResizeObserver === "function") {
        mapResizeObserver = new ResizeObserver(() => {
          if (map && !disposed) map.invalidateSize({ pan: false, animate: false });
        });
        mapResizeObserver.observe(mapContainer);
      }
      baseLayers = createBaseLayers(L);
      renderBaseLayer();
      egibLayerController.attach(map, L);
      if (!ctx.startDemo) {
        planningLayerController.attach(map, L);
        thematicLayerController.attach(map,L);
      }
      mapTools.attach(map, L, getDzialkiState().measurement);
      terrain?.attach(map, L);
      map.on("zoomend", syncZoom);
      map.on("movestart", () => { mapMoving = true; });
      map.on("moveend", () => {
        mapMoving = false;
        if (!map || disposed) return;
        const center = map.getCenter();
        updateDzialkiState({
          center: [center.lat, center.lng],
          zoom: map.getZoom(),
        });
      });
      mapStatus.textContent = "";
      mapStatus.hidden = true;
      parcelPdf.refresh();
      parcelImport?.refresh();
      syncZoom();
      const savedState = getDzialkiState();
      if (savedState.mapSelectionInitialized) {
        egibLayerController.restoreSelections(savedState.selectedMapParcels);
      }
      if (pendingSearchSelection) showSelectedParcel(pendingSearchSelection);
      else if (savedState.selectedParcel && !savedState.mapSelectionInitialized) showSelectedParcel(savedState.selectedParcel);
      pendingSearchSelection = null;
    } catch {
      mapStatus.textContent = "Nie udało się uruchomić mapy. Odśwież stronę i spróbuj ponownie.";
    }
  }).catch(() => {
    if (!disposed) mapStatus.textContent = "Nie udało się załadować lokalnej mapy. Odśwież stronę i spróbuj ponownie.";
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    loadingIndicator?.cleanup();
    unsubscribeHealth();
    unmountSearch();
    detachRetry();
    terrain?.cleanup();
    mapTools?.cleanup();
    parcelImport?.cleanup();
    parcelPdf?.cleanup();
    imageryInfo?.cleanup();
    archiveStatus.cleanup();
    archiveComparison?.hide();
    mapResizeObserver?.disconnect();
    egibLayerController?.cleanup();
    planningLayerController?.cleanup();
    thematicLayerController?.cleanup();
    if (map) {
      map.off("zoomend", syncZoom);
      map.remove();
      map = null;
    }
    root.replaceChildren();
  }
  return function unmountDzialki() {
    if (disposed) return;
    const task = parcelPdf?.task();
    if (!task) return dispose();
    moveToBackground({ root, key, task, dispose, unmount: unmountDzialki });
  };
}

export const dzialkiModule = Object.freeze({
  id: "dzialki",
  label: "Analiza działki",
  description: "Mapa i podkłady działek w natywnej zakładce.",
  backend: "Dzialki",
  mount: mountDzialki,
});
