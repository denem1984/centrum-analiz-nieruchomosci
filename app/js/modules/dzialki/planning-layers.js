import { checkBackend, getBackendStatus, subscribeBackendStatus } from "../../health.js";
import { getDzialkiState, updateDzialkiState } from "./state.js";
import { attachTileRetry } from "./tile-retry.js";
import { buildMapClickFeatureInfoUrl, countVisibleKiegTiles, EGiB_MIN_ZOOM } from "./egib-layers.js";
import { loadPlanningProjection, createEmapaLayer } from "./planning-projection.js";
import { PLANNING_LAYERS, MPZP_WMS, POG_GUGIK_WMS, NO_MPZP,buildEmapaCapabilitiesUrl, buildMpzpMapInfoLink,
  buildEmapaInfoUrl, buildDraftZoneInfoUrl, parseEmapaInfo, parseDraftZoneInfo, planningRequest, loadMpzp, loadRuPlanInfo } from "./planning-services.js";
import { renderMpzp, renderMpzpPreview, renderAdoptedPog, renderDraftPog } from "./planning-popup.js";
import { addParcelPlans, loadParcelMpzp, readParcelPoint } from "./mpzp-parcel.js";
import { loadParcelPoints } from "./mpzp-points.js";
import { mapPopupOptions, updateMapPopup } from "../../location/map-popup.js";
import { installMpzpTileFallback } from "./mpzp-tiles.js";
import { parcelContainsPoint } from "./egib.js";
import { communesAt } from "./mpzp-municipal.js";
import { pogDetails, pogStatusLayer } from "./planning-pog.js";
import { addParcelZones, municipalPogInfo } from "./pog-info.js";
import { parcelPogAreas } from "./pog-parcel.js";
import { citySource, planningCommune } from "./mpzp-local-sources.js";
import { startDrawing } from "./mpzp-popup-drawing.js";

const HELP = {
  mpzp: "Typowe oznaczenia MPZP — dokładne znaczenie ustala konkretna uchwała: MN – zabudowa jednorodzinna; MW – wielorodzinna; MU – mieszkaniowo-usługowa; U – usługi; UC – handel wielkopowierzchniowy; UO – oświata; UZ – zdrowie; US – sport/rekreacja; P – produkcja, składy, magazyny; PU – produkcyjno-usługowa; R – rolnictwo; RM – zabudowa zagrodowa; ZL/LS – lasy; ZP – parki; ZN – zieleń nieurządzona; ZC – cmentarze; ZD – ogrody działkowe; WS – wody; KDG/KDZ/KDL/KDD – drogi; KK – kolej; KS – parkingi; E/W/K/G/C – infrastruktura techniczna.",
  buildingLines: "Linie zabudowy, w tym nieprzekraczalne, z planów publikowanych wektorowo przez gminy. Rodzaje oznaczeń pokazuje legenda poniżej. Wymagają dużego zbliżenia (skala 1:5 000 lub bliższa); brak linii na mapie nie oznacza braku ograniczeń w planie. Plany dostępne wyłącznie jako raster nie mają osobnej geometrii linii. Źródło: Geoportal / KIMPZP.",
  pogPending: "Obejmuje plany w procedurze przyjmowania, w tym uchwalone oczekujące na wejście w życie. Datę podajemy, gdy źródło ją udostępnia.",
  pogDraftGugik: "Legenda stref planistycznych – GUGiK. Kliknij mapę w obrębie strefy, aby zobaczyć jej oznaczenie i dane.",
};
const MUNICIPAL_POG_LAYERS = ["pogAdopted", "pogPending"];
const POG_DETAIL_LAYERS = [...MUNICIPAL_POG_LAYERS, "pogDraftRu"];
export const MPZP_SYMBOLS_HELP = HELP.mpzp;
export const PLANNING_LEGEND_URLS = Object.freeze({
  buildingLines: "https://opendata.geoportal.gov.pl/Geoportal/ikony/mpzp/mpzp-lzb.png",
  pogDraftGugik: POG_GUGIK_WMS + "?version=1.3.0&service=WMS&request=GetLegendGraphic&sld_version=1.1.0&layer=strefaPlanistyczna&format=image/png&STYLE=default",
});
function node(document, tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}
function mercator(lng, lat) {
  const r = 6378137, phi = Math.max(-85.0511287798, Math.min(85.0511287798, lat)) * Math.PI / 180;
  return [r * lng * Math.PI / 180, r * Math.log(Math.tan(Math.PI / 4 + phi / 2))];
}

export function mountPlanningLayers(container, options = {}) {
  const document = options.document ?? globalThis.document;
  const { readState = getDzialkiState, writeState = updateDzialkiState } = options;
  const fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
  const setTimer = options.setTimeoutFn ?? setTimeout, clearTimer = options.clearTimeoutFn ?? clearTimeout;
  const now = options.nowFn ?? Date.now;
  const entries = new Map();
  const capabilities = new Map();
  const nationalPog = new Map();
  const parcelZones = new Map();
  // Gminy, w których ostatni odczyt podał oznaczenie tekstem. Rysunek nie jest tam potrzebny, więc nie rusza z góry.
  const described = new Set();
  let map, L, disposed = false, viewTimer = null, coverageController = null, popupController = null, activePopupRoot = null;
  let popupBackendStatus = null;
  let activePopup = null;
  let coverageGeneration = 0;
  const enabled = () => readState().planningLayers;
  const hasPlanningPopup = () => enabled().mpzp || enabled().pogDraftGugik || POG_DETAIL_LAYERS.some(id => enabled()[id]);

  for (const [id, def] of Object.entries(PLANNING_LAYERS)) {
    const row = node(document, "div", undefined, "dzialki-planning-row");
    const input = node(document, "input");
    input.type = "checkbox";
    input.id = "dzialki-planning-" + id;
    input.dataset.planningLayer = id;
    input.checked = enabled()[id];
    const label = node(document, "label", def.label);
    label.htmlFor = input.id;
    row.append(input, label);
    if (HELP[id]) {
      const help = node(document, "p", options.displayOnly && id === "pogDraftGugik"
        ? "Legenda stref planistycznych – GUGiK. Oznaczenia wybranego punktu sprawdzisz w module Działki."
        : HELP[id], "dzialki-planning-help");
      help.id = input.id + "-help";
      help.hidden = true;
      const button = node(document, "button", "?", "dzialki-layer-help-button");
      button.type = "button";
      button.setAttribute("aria-label", "Informacja: " + def.label);
      button.setAttribute("aria-controls", help.id);
      button.setAttribute("aria-expanded", "false");
      let image;
      button.addEventListener("click", () => {
        help.hidden = !help.hidden;
        button.setAttribute("aria-expanded", String(!help.hidden));
        if (!help.hidden && PLANNING_LEGEND_URLS[id] && !image) {
          image = node(document, "img");
          image.alt = "Legenda: " + def.label;
          image.src = PLANNING_LEGEND_URLS[id];
          help.append(image);
        }
      });
      row.append(button);
      container.append(row, help);
    } else container.append(row);
    const status = node(document, "p", "Warstwa wyłączona.", "dzialki-planning-status");
    status.dataset.planningStatus = id;
    status.dataset.reportLayer = def.label;
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const retry = node(document, "button", "Spróbuj ponownie: " + def.label, "dzialki-planning-retry");
    retry.type = "button";
    retry.hidden = true;
    container.append(status, retry);
    const entry = { id, def, input, status, retry, layers: [], retries: [], timer: null, started: null, coverage: "inactive", coverageText: "" };
    entries.set(id, entry);
    input.addEventListener("change", () => {
      writeState({ planningLayers: { ...enabled(), [id]: input.checked } });
      options.onLayerChange?.();
      sync(entry);
      if (MUNICIPAL_POG_LAYERS.includes(id)) scheduleCoverage();
    });
    retry.addEventListener("click", () => {
      for (const layer of entry.layers) layer.redraw?.();
      sync(entry);
      if (MUNICIPAL_POG_LAYERS.includes(id)) scheduleCoverage();
    });
  }

  function stopMonitor(entry) {
    if (entry.timer !== null) clearTimer(entry.timer);
    entry.timer = null;
  }
  function monitor(entry) {
    stopMonitor(entry);
    if (disposed || !map || !enabled()[entry.id]) return;
    const stats = countVisibleKiegTiles(entry.layers, map);
    entry.status.dataset.loaded = String(stats.loaded);
    entry.status.dataset.total = String(stats.total);
    const awaitingCoverage = ["loading", "error"].includes(entry.coverage);
    const mpzpTiles = entry.id === "mpzp" ? Object.values(entry.layers[0]?._tiles ?? {}).filter(r => r.current !== false) : [];
    const partialDrawing = mpzpTiles.some(r => r.el?.dataset?.mpzpPartial === "true" && r.el?.complete);
    const allTilesLoaded = stats.total > 0 && stats.missing === 0;
    const complete = allTilesLoaded && !awaitingCoverage && !partialDrawing;
    const exhausted = now() - entry.started >= 40000 || entry.coverage === "error" || (partialDrawing && stats.missing === 0);
    entry.status.dataset.state = complete ? "complete" : exhausted ? "incomplete" : "loading";
    entry.status.textContent = (allTilesLoaded ? "Kafelki wczytane: " : exhausted ? "Niepełne wczytanie: " : "Wczytywanie: ")
      + stats.loaded + "/" + stats.total + (entry.coverageText ? ". " + entry.coverageText : "");
    if (entry.id === "mpzp") {
      const sources = new Set(mpzpTiles.flatMap(r => (r.el?.dataset?.mpzpSource || "").split(" + ")).filter(Boolean));
      if (sources.size) entry.status.textContent += ". Źródło rysunku: " + [...sources].join(", ");
      if (map.getZoom() < 13) entry.status.textContent += ". Rysunki gminne dostępne od przybliżenia 13.";
      if (partialDrawing) {
        const issues = [...new Set(mpzpTiles.filter(r => r.el?.dataset?.mpzpPartial === "true")
          .map(r => r.el.dataset.mpzpIssue).filter(Boolean))];
        entry.status.textContent += ". Część źródeł dla tego widoku jest niedostępna"
          + (issues.length ? " (" + issues.join("; ") + ")." : ".");
      }
    }
    if (entry.id === "buildingLines") entry.status.textContent += ". Linie wymagają dużego zbliżenia (1:5 000 lub bliżej) i danych wektorowych gminy.";
    entry.retry.hidden = complete || !exhausted;
    if (!complete && !exhausted) entry.timer = setTimer(() => {
      entry.timer = null;
      for (const retry of entry.retries) retry.retryIncompleteVisible();
      monitor(entry);
    }, Math.min(3000, Math.max(0, 40000 - (now() - entry.started))));
  }
  function remove(entry) {
    stopMonitor(entry);
    for (const retry of entry.retries) retry.cancel();
    entry.retries = [];
    for (const layer of entry.layers) {
      if (map?.hasLayer(layer)) map.removeLayer(layer);
    }
    entry.layers = [];
  }
  function watch(entry, layer) {
    entry.layers.push(layer);
    const start = (event) => {
      if (!event.tile?.dataset) return;
      event.tile.dataset.planningPending = "true";
      event.tile.dataset.reportPlanningLayer = entry.id;
    };
    const finish = (event) => {
      if (event.tile?.dataset) event.tile.dataset.planningPending = "false";
      monitor(entry);
    };
    layer.on("tileloadstart", start);
    for (const event of ["tileload", "tileerror", "tileunload"]) layer.on(event, finish);
    const retry = attachTileRetry(layer, {
      setTimeoutImpl: setTimer, clearTimeoutImpl: clearTimer,
      isVisible: (event) => map?.hasLayer(layer) && event.tile?.dataset?.planningPending !== "true"
        && event.tile?.dataset?.tileState !== "loading",
      retryTile: (event, target) => {
        if (event.tile?.retryPlanningTile) event.tile.retryPlanningTile();
        else if (target.getTileUrl && event.coords && event.tile?.removeAttribute) {
          event.tile.removeAttribute("src");
          event.tile.src = target.getTileUrl(event.coords);
        } else target.redraw();
      },
    });
    const cancel = retry.cancel;
    entry.retries.push({ ...retry, cancel() {
      cancel();
      layer.off("tileloadstart", start);
      for (const event of ["tileload", "tileerror", "tileunload"]) layer.off(event, finish);
    } });
    map.addLayer(layer);
  }
  function sync(entry) {
    if (!map || disposed) return;
    if (!enabled()[entry.id]) {
      remove(entry);
      entry.status.dataset.state = "inactive";
      entry.status.textContent = "Warstwa wyłączona.";
      entry.retry.hidden = true;
      entry.coverage = "inactive"; entry.coverageText = "";
      return;
    }
    entry.started = now();
    if (!entry.layers.length) {
      const def = entry.def;
      const layer = L.tileLayer.wms(def.url, { pane: "overlayPane", layers: def.layers, styles: def.styles,
        version: def.version, crs: L.CRS[def.crs], format: "image/png", transparent: true, opacity: def.opacity,
        tileSize: def.tileSize, maxZoom: 22, updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 1,
        attribution: "© " + (def.url.includes("rejestr-urbanistyczny") ? "Rejestr Urbanistyczny" : "GUGiK / Geoportal"),
        className: "dzialki-planning-tile-" + entry.id,
      });
      if (entry.id === "mpzp") installMpzpTileFallback(layer, { document, fetchImpl });
      watch(entry, layer);
    }
    monitor(entry);
  }

  async function parcelIdAt(latlng, signal) {
    const xml = await planningRequest(buildMapClickFeatureInfoUrl(latlng), { fetchImpl, signal, format: "text" });
    const match = xml.match(/<Attribute\b[^>]*\bName\s*=\s*["']Identyfikator działki["'][^>]*>([\s\S]*?)<\/Attribute\s*>/i);
    const id = match?.[1]?.replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
    return /^\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?[0-9A-Za-z./-]{1,32}$/.test(id ?? "") ? id : null;
  }
  async function hasCapabilities(teryt, signal) {
    if (capabilities.has(teryt)) return capabilities.get(teryt);
    try {
      const response = await planningRequest(buildEmapaCapabilitiesUrl(teryt), { fetchImpl, signal, format: "text" });
      if (!/WMS_Capabilities|WMT_MS_Capabilities/.test(response) || /ServiceException|ExceptionReport/.test(response)) throw new Error("Brak poprawnego dokumentu WMS.");
      capabilities.set(teryt, true);
      return true;
    } catch (error) {
      if (error.status === 404) { capabilities.set(teryt, false); return false; }
      // e-mapa nie zezwala przeglądarce odczytać odpowiedzi 404, więc brak usługi gminy wygląda jak błąd sieci.
      if (error instanceof TypeError) return false;
      throw error;
    }
  }
  async function municipalityAt(latlng, signal) {
    const current = readState().selectedParcel;
    if (current?.parcel?.id && parcelContainsPoint(current.geometry, latlng)) return current.parcel.id.slice(0, 6);
    const id = await parcelIdAt(latlng, signal).catch(() => { signal.throwIfAborted(); return null; });
    if (id) return id.slice(0, 6);
    const codes = await communesAt({ x: latlng.lng, y: latlng.lat }, 4326, url => planningRequest(url, { signal, fetchImpl }));
    if (codes.length !== 1) throw new Error("Nie ustalono gminy w tym miejscu.");
    return codes[0];
  }

  async function emapaPog(teryt, latlng, signal) {
    if (!await hasCapabilities(teryt, signal)) return null;
    const project = await (options.loadProjection ?? loadPlanningProjection)();
    signal.throwIfAborted();
    const xml = await planningRequest(buildEmapaInfoUrl(teryt, project([latlng.lng, latlng.lat])), { signal, fetchImpl, format: "text" });
    return parseEmapaInfo(xml, options.DOMParser ?? globalThis.DOMParser);
  }

  // Usługi gmin mają ten sam układ warstw. Adres iGeoMap podaje państwowy spis usług, więc nie odpytujemy go na próbę.
  async function municipalPog(teryt, latlng, signal) {
    const info = await municipalPogInfo(teryt, latlng, { signal, fetchImpl, loadProjection: options.loadProjection });
    return info === undefined ? emapaPog(teryt, latlng, signal) : info;
  }

  // Rejestr rysuje już ten plan, więc drugi rysunek z gminy tylko by go zasłonił.
  async function drawnNationally(teryt, layerId, latlng, signal) {
    const key = teryt + layerId;
    if (!nationalPog.has(key)) {
      const found = await loadRuPlanInfo("pog", latlng, { signal, fetchImpl, layerId, timeout: 8500 })
        .then(data => Boolean(data.plan || data.zones.length)).catch(() => { signal.throwIfAborted(); return null; });
      if (found === null) return false;
      nationalPog.set(key, found);
    }
    return nationalPog.get(key);
  }

  function municipalVersion(data, layerId) {
    if (!data) return null;
    if ("layerId" in data) return data.layerId === layerId ? data : null;
    const { plan, zones } = data;
    const planStatus = pogStatusLayer(plan?.status ?? plan?.Status);
    const matchingZones = zones.filter(zone => (pogStatusLayer(zone.status ?? zone.Status) ?? planStatus) === layerId);
    if (!matchingZones.length && planStatus !== layerId) return null;
    const pointPlan = planStatus === layerId ? {
      ...plan, tytul: plan.tytul ?? plan["Tytuł"],
      wejscieWZycie: plan.dataWejsciaWZycie ?? plan["Data wejścia w życie"],
      wersjaOd: plan.obowiazujeOd ?? plan["Obowiązuje od"],
      status: plan.status ?? plan.Status,
    } : null;
    return { zones: matchingZones, plan: pointPlan, source: "Gminny WMS" };
  }

  function clearSupplement(entry) {
    while (entry.layers.length > 1) {
      entry.retries.pop().cancel();
      const old = entry.layers.pop();
      if (map?.hasLayer(old)) map.removeLayer(old);
    }
    entry.municipalCode = null;
  }

  function scheduleCoverage() {
    if (viewTimer !== null) clearTimer(viewTimer);
    coverageController?.abort();
    const generation = ++coverageGeneration;
    const current = MUNICIPAL_POG_LAYERS.filter(id => enabled()[id]).map(id => entries.get(id));
    if (!current.length || !map || disposed) return;
    if (map.getZoom() < 13) {
      for (const entry of current) {
        clearSupplement(entry);
        entry.coverage = "below-zoom";
        entry.coverageText = "Uzupełnienie gminne dostępne od przybliżenia 13";
        monitor(entry);
      }
      return;
    }
    for (const entry of current) {
      entry.coverage = "loading";
      if (!entry.municipalCode) entry.coverageText = "Sprawdzanie uzupełnienia gminnego POG";
      monitor(entry);
    }
    viewTimer = setTimer(async () => {
      viewTimer = null;
      const controller = new AbortController();
      coverageController = controller;
      const { signal } = controller;
      const stale = () => signal.aborted || disposed || generation !== coverageGeneration;
      try {
        const center = map.getCenter();
        const teryt = await municipalityAt(center, signal);
        for (const entry of current) if (entry.municipalCode !== teryt) clearSupplement(entry);
        const info = await municipalPog(teryt, center, signal);
        if (stale()) return;
        const versions = current.filter(entry => municipalVersion(info, entry.id));
        const drawn = await Promise.all(versions.map(entry => info.layerId ? drawnNationally(teryt, entry.id, center, signal) : false));
        if (stale()) return;
        const matches = versions.filter((_, index) => !drawn[index]);
        const projection = matches.some(entry => entry.municipalCode !== teryt)
          ? await (options.loadProjection ?? loadPlanningProjection)() : null;
        if (stale()) return;
        for (const entry of current) {
          if (matches.includes(entry)) {
            if (entry.municipalCode !== teryt) {
              watch(entry, info.city ? L.tileLayer.wms(info.city.endpoint, { pane: "overlayPane", layers: info.city.drawing, styles: "", version: "1.3.0", crs: L.CRS.EPSG4326,
                format: "image/png", transparent: true, opacity: 0.6, tileSize: 512, minZoom: 13, maxZoom: 22, updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 1,
                attribution: "Plan ogólny: " + info.city.name })
                : (options.createEmapaLayer ?? createEmapaLayer)(L, { project: projection, teryt: info.layerId ? planningCommune(teryt) : teryt, igeomap: Boolean(info.layerId), documentRef: document }));
              entry.municipalCode = teryt;
            }
            entry.coverage = "ready";
            entry.coverageText = "Uzupełnienie gminne POG aktywne";
          } else {
            clearSupplement(entry);
            entry.coverage = "no-data";
            entry.coverageText = versions.includes(entry) ? "Plan rysuje Rejestr Urbanistyczny" : "Brak gminnych danych dla tego statusu w środku widoku";
          }
          monitor(entry);
        }
      } catch {
        if (stale()) return;
        for (const entry of current) {
          clearSupplement(entry);
          entry.coverage = "error";
          entry.coverageText = "Nie udało się sprawdzić uzupełnienia gminnego POG";
          monitor(entry);
        }
      }
    }, 500);
  }
  function resetView() {
    for (const entry of entries.values()) if (enabled()[entry.id]) { entry.started = now(); monitor(entry); }
    scheduleCoverage();
  }
  const cancelPopupRequests = () => popupController?.abort();
  function updatePopupLayout() {
    const content = activePopup?.getContent?.();
    if (content === activePopupRoot || content?.contains?.(activePopupRoot)) updateMapPopup(activePopup);
  }
  const unsubscribe = (options.subscribeBackendStatus ?? subscribeBackendStatus)("Dzialki", (status) => {
    if (popupBackendStatus && status.state === "waking") popupBackendStatus.textContent = "Usługa się budzi · oczekiwanie: " + status.waitSeconds + " s";
  });
  async function backendReady(signal) {
    signal.throwIfAborted();
    const cached = (options.getBackendStatus ?? getBackendStatus)("Dzialki");
    if (cached.state !== "ready") {
      const result = await (options.checkBackend ?? checkBackend)("Dzialki", { force: cached.state === "error" });
      signal.throwIfAborted();
      if (result.state !== "ready") throw new Error("Backend nie odpowiedział.");
    }
  }
  function extendPopup(content, event, selection = null) {
    popupController?.abort();
    if (disposed || !hasPlanningPopup()) return content;
    const controller = new AbortController();
    popupController = controller;
    const signal = controller.signal;
    const root = node(document, "div", undefined, "dzialki-planning-popup");
    if (typeof content === "string") root.append(node(document, "p", content));
    else root.append(content);
    activePopupRoot = root;
    let idTask, pogAreas, planAreas, earlyDrawing = null, fresh = false;
    // Granice planów odczytane do podglądu służą też pełnemu wynikowi. Inny punkt działki ma własny odczyt.
    const loadPlanAreas = request => request.point === event.latlng ? planAreas ??= loadParcelMpzp(request) : loadParcelMpzp(request);
    const parcelId = () => idTask ??= selection?.parcel?.id
      ? Promise.resolve(selection.parcel.id) : parcelIdAt(event.latlng, signal);
    const requestOptions = { signal, fetchImpl };
    function section(label, load, render, empty, { enableMapLink = false, more, onEmpty } = {}) {
      const section = node(document, "section");
      section.append(node(document, "h4", label));
      const status = node(document, "p", "Wczytywanie…");
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      section.append(status);
      const body = node(document, "div");
      const retry = node(document, "button", "Spróbuj ponownie");
      retry.type = "button";
      retry.hidden = true;
      section.append(body, retry);
      root.append(section);
      function appendMapLink() {
        // An ordinary link also works when the provider does not expose CORS for HTML.
        const anchor = node(document, "a", "Otwórz usługę MPZP w Geoportalu");
        anchor.dataset.appOnly = "";
        anchor.href = MPZP_WMS;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        body.append(anchor);
        void Promise.resolve().then(() => (options.loadProjection ?? loadPlanningProjection)())
          .then(project => {
            if (signal.aborted || disposed || !body.contains(anchor)) return;
            anchor.href = buildMpzpMapInfoLink(project([event.latlng.lng, event.latlng.lat]));
            anchor.textContent = "Sprawdź ten punkt w usłudze MPZP Geoportalu";
            updatePopupLayout();
          }).catch(() => {});
      }
      let runs = 0;
      async function run() {
        retry.hidden = true;
        body.replaceChildren();
        section.dataset.state = "loading";
        status.textContent = "Wczytywanie…";
        try {
          const current = ++runs;
          let waiting = true;
          const result = await load((text, draw) => {
            if (!waiting || signal.aborted || disposed || current !== runs) return;
            draw(body);
            status.textContent = text;
            updatePopupLayout();
          }).finally(() => { waiting = false; });
          if (signal.aborted || disposed) return;
          body.replaceChildren();
          let found = false;
          const show = (data, draw) => {
            if (draw) found = render(document, body, data);
            const incomplete = data?.incomplete;
            section.dataset.state = incomplete ? "incomplete" : found ? "ready" : "empty";
            status.textContent = incomplete ? "Nie udało się sprawdzić wszystkich źródeł planu. Wynik jest niepełny." : found ? "" : data?.emptyText ?? empty;
            if (draw && enableMapLink && !found) appendMapLink();
            retry.hidden = !incomplete;
            if (onEmpty) onEmpty(section.hidden = section.dataset.state === "empty");
            updatePopupLayout();
          };
          show(result, true);
          void more?.(result).then(next => {
            if (next && !signal.aborted && !disposed && current === runs) show(next, Boolean(next.whole) || next.wholeParcel !== undefined);
          }).catch(() => {});
        } catch {
          if (signal.aborted || disposed) return;
          section.dataset.state = "error";
          status.textContent = "Nie udało się pobrać informacji z usługi. Spróbuj ponownie.";
          if (enableMapLink) appendMapLink();
          retry.hidden = false;
          updatePopupLayout();
        }
      }
      retry.addEventListener("click", () => { idTask = null; pogAreas = null; planAreas = null; fresh = true; void run(); });
      signal.addEventListener("abort", () => {
        if (section.dataset.state === "loading") {
          section.dataset.state = "cancelled";
          status.textContent = "Anulowano sprawdzanie. Kliknij ponownie wybrane miejsce.";
          retry.hidden = true;
        }
      }, { once: true });
      void run();
      return status;
    }
    const wholeRequest = (geometry, parcelId) => ({ ...requestOptions, geometry, parcelId, loadProjection: options.loadProjection, loadAreas: loadPlanAreas });
    if (enabled().mpzp) popupBackendStatus = section("Plan miejscowy", async preview => {
      let parcelFailed = false;
      const id = await parcelId().catch((error) => {
        if (signal.aborted) throw error;
        parcelFailed = true;
        return null;
      });
      earlyDrawing?.finish();
      earlyDrawing = null;
      let backendAvailable = true;
      try {
        await backendReady(signal);
      } catch (error) {
        if (signal.aborted) throw error;
        backendAvailable = false;
      }
      const geometry = selection?.geometry, commune = id?.slice(0, 6);
      const showPreview = data => preview("Sprawdzam oznaczenie terenu…", body => renderMpzpPreview(document, body, data));
      const onPreview = plans => {
        showPreview({ plans });
        if (geometry && id) void addParcelPlans({ plans, point: event.latlng }, wholeRequest(geometry, id)).then(next => { if (next?.whole) showPreview(next); }).catch(() => {});
      };
      // Plan ma pierwszeństwo: pytanie o kolejny punkt działki zwalnia połączenia zajęte przez rysunek.
      const onNational = () => {
        if (geometry && commune && !described.has(commune) && !citySource(planningCommune(commune))?.server) earlyDrawing = startDrawing(geometry, requestOptions);
      };
      const result = await readParcelPoint(event.latlng, id && geometry,
        point => loadMpzp(point, id, { ...requestOptions, backendAvailable, includeDrawing: Boolean(geometry), fresh, ...(point === event.latlng ? { onPreview, onNational } : { onNational: () => earlyDrawing?.finish() }) }))
        .catch(error => { earlyDrawing?.finish(); throw error; });
      return { ...result, geometry, parcelId: id, commune, drawingOptions: { ...requestOptions, ...(earlyDrawing && { fetchImpl: earlyDrawing.fetchImpl }) }, incomplete: result.incomplete || parcelFailed };
    }, (page, body, data) => {
      const found = renderMpzp(page, body, data);
      earlyDrawing?.finish();
      if (data.geometry && data.commune && !data.whole) described[body.querySelector("details.dzialki-mpzp-drawing") && !data.drawingSource?.ownDrawing ? "delete" : "add"](data.commune);
      return found;
    }, NO_MPZP, { enableMapLink: true, more: async result => result.geometry && result.parcelId
      ? addParcelPlans(result, { ...wholeRequest(result.geometry, result.parcelId), readPoints: loadParcelPoints }) : null });
    let pogMunicipality;
    const forPog = () => pogMunicipality ??= selection?.parcel?.id
      ? Promise.resolve(selection.parcel.id.slice(0, 6)) : municipalityAt(event.latlng, signal);
    // Udziały odczytane raz dla działki służą też przy kolejnych kliknięciach.
    async function zonesOnParcel(result, layerId) {
      const { geometry, parcel } = selection, key = [parcel.id, layerId, result.source, result.plan?.id].join("|");
      if (!parcelZones.has(key)) {
        pogAreas ??= parcelPogAreas({ geometry, teryt: planningCommune(parcel.id.slice(0, 6)), ...requestOptions, loadProjection: options.loadProjection });
        const found = await pogAreas(result, layerId);
        if (!found?.infill) return found;
        parcelZones.set(key, found);
      }
      return parcelZones.get(key);
    }
    // Statusy planu ogólnego bez danych zbiera jedno zdanie zamiast osobnych części okienka.
    const emptyPog = new Set(), emptyNote = node(document, "p", "", "dzialki-planning-empty");
    const noteEmpty = id => empty => {
      emptyPog[empty ? "add" : "delete"](id);
      const names = Object.keys(PLANNING_LAYERS).filter(key => emptyPog.has(key)).map(key => PLANNING_LAYERS[key].label.replace("Plan ogólny gminy – ", ""));
      emptyNote.textContent = names.length ? "Źródła nie podały planu ogólnego w statusie: " + names.join(", ") + "." : "";
    };
    for (const id of POG_DETAIL_LAYERS.filter(id => enabled()[id])) {
      section(PLANNING_LAYERS[id].label, () => pogDetails(id, event.latlng, {
        ...requestOptions,
        municipal: async () => municipalVersion(await municipalPog(await forPog(), event.latlng, signal), id),
      }), renderAdoptedPog, "",
      { onEmpty: noteEmpty(id), more: result => addParcelZones(result, id, selection?.geometry && selection.parcel?.id ? zonesOnParcel : null) });
    }
    if (enabled().pogDraftGugik) section("Projektowany plan ogólny – GUGiK", async () => {
      const bounds = map.getBounds(), size = map.getSize();
      const sw = mercator(bounds.getWest(), bounds.getSouth()), ne = mercator(bounds.getEast(), bounds.getNorth());
      const html = await planningRequest(buildDraftZoneInfoUrl({ bbox: [...sw, ...ne], size,
        pixel: event.containerPoint ?? map.latLngToContainerPoint(event.latlng) }), { signal, fetchImpl, format: "text" });
      return parseDraftZoneInfo(html, options.DOMParser ?? globalThis.DOMParser);
    }, renderDraftPog, "", { onEmpty: noteEmpty("pogDraftGugik") });
    root.append(emptyNote);
    return root;
  }
  async function standaloneClick(event) {
    if (options.isMapInteractionBlocked?.()) return;
    popupController?.abort();
    if (disposed || !map || !L || !(hasPlanningPopup() || options.hasAdditionalPopup?.())) return;
    const egib = getDzialkiState().egibLayers;
    if (map.getZoom() >= EGiB_MIN_ZOOM && (egib.numbers || egib.parcels)) return;
    const base = node(document,"p","Informacje dla wskazanego miejsca.");
    const content = options.extendStandalonePopup ? options.extendStandalonePopup(base,event) : extendPopup(base,event);
    activePopup = L.popup(mapPopupOptions(map)).setLatLng(event.latlng).setContent(content).openOn(map);
    options.onPopupOpen?.(activePopup);
  }
  const closePopup = (event) => {
    const content = event.popup?.getContent?.();
    if (content === activePopupRoot || content?.contains?.(activePopupRoot)) popupController?.abort();
  };
  return {
    extendPopup,
    cancelMapInteraction: cancelPopupRequests,
    onPopupOpen(popup) { activePopup = popup; },
    attach(nextMap, nextL) {
      map = nextMap;
      L = nextL;
      for (const entry of entries.values()) sync(entry);
      map.on("moveend", resetView);
      map.on("zoomend", resetView);
      if (!options.displayOnly) map.on("click", standaloneClick);
      map.on("popupclose", closePopup);
      for (const name of ["dragstart", "zoomstart", "keydown"]) map.on(name, cancelPopupRequests);
      scheduleCoverage();
    },
    cleanup() {
      if (disposed) return;
      disposed = true;
      if (viewTimer !== null) clearTimer(viewTimer);
      coverageController?.abort();
      popupController?.abort();
      unsubscribe();
      for (const entry of entries.values()) remove(entry);
      for (const [name, handler] of [["moveend", resetView], ["zoomend", resetView], ["click", standaloneClick], ["popupclose", closePopup]]) map?.off(name, handler);
      for (const name of ["dragstart", "zoomstart", "keydown"]) map?.off(name, cancelPopupRequests);
    },
  };
}
