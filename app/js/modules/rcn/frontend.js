import { asFiniteNumber, codeLabel, marketKind, prepareRcnRecords, rateExtrema, rateLabel, rateReason, recordKey, reviewRcnRows } from "./records.js";
import { qualificationFacts, rcnSample, selectRcnRates, wordExportRecords } from "./rates.js";
import { rcnWorkbook, rcnWorkbookBlob } from "./report-xlsx.js";
import { locationLine, locationNotice, streetName } from "../../location/shared.js";
import { matchOffersReport, subscribeOffersReport } from "../../location/market-report.js";
import { combinedReport, transactionReport } from "../../location/combined-report.js";
import { mountMapLayerPanel } from "../../location/map-layer-panel.js";
import { POLAND_VIEW, locationMapView } from "../../location/map-view.js";
import { enablePreciseMapZoom, MAP_ZOOM_OPTIONS } from "../../location/map-zoom.js";
import { fitOpenMapPopup, mapPopupOptions } from "../../location/map-popup.js";
import { loadXlsx } from "../oferty/export.js";
import { offerCount } from "../oferty/results.js";
import { demoRcnWord, prepareRcnWord } from "./report-word.js";
import { groupByPoint, mountPointMenu, pointColors, recordPlace, similarItem } from "./map-points.js";
import { similarQueue } from "../../location/similar-queue.js";

// Frontend port of denem1984/rcn-web-app static/app.js at 85cb2f91348e10fc1fa3491c5e4e0c07b4a952bb.
export function scrollToTransactionRow(row) {
  const tableViewport = row.closest(".table-wrap");
  const viewport = tableViewport.getBoundingClientRect();
  const bounds = row.getBoundingClientRect();
  if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) {
    tableViewport.scrollTop += bounds.top - viewport.top
      - (tableViewport.clientHeight - bounds.height) / 2;
  }
}

export function mountRcnFrontend(root, { L, Chart, fetch, signal, demo = false, context = {} }) {
  const window = root.ownerDocument.defaultView;
  const timers = new Set();
  function later(callback, delay) {
    if (signal.aborted) return null;
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      callback();
    }, delay);
    timers.add(timer);
    return timer;
  }
  function cancelLater(timer) {
    window.clearTimeout(timer);
    timers.delete(timer);
  }
  signal.addEventListener("abort", () => {
    for (const timer of timers) window.clearTimeout(timer);
    timers.clear();
    priceChart?.destroy();
    histChart?.destroy();
    unmountMapLayers?.();
    map?.remove();
  }, { once: true });

  const $ = (id) => root.getElementById(id);
  const shared = context.sharedSearch;
  const location = context.location;
  const tentativeRatesByMode = { lokale: true };
  const fmtMoney = (v) => v == null ? "—" : new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 }).format(v) + " zł";
  const fmtNum = (v, d = 2) => v == null ? "—" : new Intl.NumberFormat("pl-PL", { maximumFractionDigits: d }).format(v);
  const fmtPct = (v) => v == null ? "—" : (v > 0 ? "+" : "") + new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 1 }).format(v) + "%";
  const fmtArea = (v) => v == null ? "—" : fmtNum(v, 1) + " m²";
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  $("rcn-demo-note").hidden = !demo;
  if (shared) {
    $("reportOffersOptions").hidden = false;
    $("reportOffersLink").href = (context.startHref ?? "#/start").replace("#/start", "#/oferty");
  }




  function landModeLabel() {
    const mode = $("land_record_mode")?.value || "";
    if (mode === "built_land") return "grunt zabudowany";
    if (mode === "unbuilt_land") return "grunt niezabudowany";
    return "działki";
  }

  function activeModuleFromInputs() {
    if ($("layer")?.value === "lokale") return "lokale";
    return ($("land_record_mode")?.value === "built_land") ? "grunt_zabudowany" : "grunt_niezabudowany";
  }

  function setModule(module) {
    stopSearch();
    const previousLayer = $("layer")?.value || "lokale";
    if (module === "grunty") module = "grunt_niezabudowany"; // zgodność z wcześniejszymi linkami / stanem

    root.querySelectorAll(".module-tab").forEach(x => {
      x.classList.toggle("active", x.dataset.module === module);
    });

    if (module === "lokale") {
      $("layer").value = "lokale";
      if (previousLayer === "dzialki") {
        // Prosty promień miejscowości obowiązuje tylko w modułach gruntowych.
        // Po powrocie do lokali czyścimy punkt/promień, żeby lokale działały jak wcześniej.
        clearMapAnalysisContext();
      }
      $("property_kind").value = "nieruchomoscLokalowa";
      if ($("land_record_mode")) $("land_record_mode").value = "land_only";
      $("searchTitle").textContent = "Wyszukiwanie — lokale";
      $("streetLabel").textContent = "Ulica";
      $("street").placeholder = "np. Kościuszki albo Barcza";
      $("areaMinLabel").textContent = "Pow. lokalu od";
      $("areaMaxLabel").textContent = "Pow. lokalu do";
      $("function").disabled = false;
      if (!$("function").value) $("function").value = "mieszkalna";
      setModuleSpecificFilters("lokale");
      if ($("exclude_outliers")) $("exclude_outliers").checked = true;
      $("streetsPanel")?.classList.remove("hidden");
      $("outliersWrap")?.classList.remove("hidden");
      $("cityFieldWrap")?.classList.add("hidden");
      $("gminaPickerWrap")?.classList.remove("hidden");
      $("basicRangeFiltersWrap")?.classList.add("hidden");
      if (!shared && $("gmina_voivodeship").options.length <= 1) loadVoivodeships();
      applyGminaModeVisibility();
    } else if (module === "grunt_niezabudowany" || module === "grunt_zabudowany") {
      const built = module === "grunt_zabudowany";
      $("layer").value = "dzialki";
      $("property_kind").value = "";
      if ($("land_record_mode")) $("land_record_mode").value = built ? "built_land" : "unbuilt_land";
      $("searchTitle").textContent = built ? "Wyszukiwanie — grunt zabudowany" : "Wyszukiwanie — grunt niezabudowany";
      $("streetLabel").textContent = "Obręb / opis pomocniczy";
      $("street").placeholder = "opcjonalnie; zwykle pozostaw puste";
      $("areaMinLabel").textContent = "Pow. gruntu od";
      $("areaMaxLabel").textContent = "Pow. gruntu do";
      $("basicRangeFiltersWrap")?.classList.remove("hidden");
      $("function").disabled = true;
      $("function").value = "";
      setModuleSpecificFilters(built ? "grunt_zabudowany" : "grunt_niezabudowany");
      $("streetsPanel")?.classList.add("hidden");
      $("outliersWrap")?.classList.add("hidden");
      $("cityFieldWrap")?.classList.add("hidden");
      $("gminaPickerWrap")?.classList.remove("hidden");
      if ($("gminaModeWrap")) $("gminaModeWrap").classList.remove("hidden");
      if ($("miejscowoscFieldWrap")) $("miejscowoscFieldWrap").classList.remove("hidden");
      if (shared) applySharedLocation();
      else if ($("gmina_voivodeship").options.length <= 1) loadVoivodeships();
      if ($("streetFieldWrap")) $("streetFieldWrap").classList.remove("hidden");
      if (!shared && selectedPlace && isValidPolandPoint(selectedPlace.lat, selectedPlace.lon) && map) {
        map.setView([Number(selectedPlace.lat), Number(selectedPlace.lon)], 13, { animate: false });
      }
    } else {
      setModule("lokale");
      return;
    }

    $("includeTentative").checked = tentativeRatesByMode[module] ?? false;
    baseRecords = [];
    lastRecords = [];
    lastAnalysis = selectRcnRates([]);
    renderQualification(lastAnalysis);
    resultQuery = renderedQuery = "";
    $("rcn-scope-warning").hidden = true;
    excludedTransactionKeys.clear();
    renderRows([]);
    renderMap([]);
    renderStreets([]);
    renderCharts([], {});
    $("stats").innerHTML = "";
    $("summaryNote").textContent = "";
    renderAudit(null);

    const moduleLabel = module === "lokale" ? "Lokale" : (module === "grunt_zabudowany" ? "Grunt zabudowany" : "Grunt niezabudowany");
    updateModulePresentation(module);

    // Jeśli te same kryteria (moduł + lokalizacja + filtry, niezależnie od zakresu dat)
    // były już wyszukane wcześniej w tej sesji — np. wracamy z Gruntów do Lokali po tym
    // samym wyszukiwaniu — przywracamy wynik z krótkotrwałej pamięci przeglądarki
    // zamiast pytać serwer od nowa. To ten sam bufor, co przy zmianie zakresu dat.
    // Uwaga: ręczne „Pomiń” dla pojedynczych transakcji nie jest tu przywracane.
    pruneSearchResultsCache();
    const key = queryExcludingDate();
    const newFrom = $("date_from")?.value || "";
    const newTo = $("date_to")?.value || "";
    const cached = searchResultsCache.find(e => e.key === key &&
      (!e.dateFrom || !newFrom || e.dateFrom <= newFrom) &&
      (!e.dateTo || !newTo || e.dateTo >= newTo));

    if (cached) {
      baseRecords = cached.records;
      lastFetchDateFrom = cached.dateFrom;
      lastFetchDateTo = cached.dateTo;
      lastFetchQuery = cached.key;
      lastDiagnostics = cached.diagnostics;
      resultQuery = cached.query;
      const minsAgo = Math.round((Date.now() - cached.timestamp) / 60000);
      refreshFromBaseRecords();
      $("status").textContent = `Wybrano moduł: ${moduleLabel}. Przywrócono z pamięci to samo wyszukiwanie (pobrane ${minsAgo < 1 ? "przed chwilą" : minsAgo + " min temu"}, bez nowego zapytania do serwera).`;
    } else {
      $("status").textContent = `Wybrano moduł: ${moduleLabel}. Kliknij „Szukaj”, aby pobrać dane.`;
    }
    scheduleVisualRefresh();
  }

  function setupModuleTabs() {
    root.querySelectorAll(".module-tab").forEach(btn => {
      if (btn.dataset.tabsReady) return;
      btn.dataset.tabsReady = "1";
      btn.addEventListener("click", () => setModule(btn.dataset.module));
    });
  }


  function formatApiError(detail) {
    if (!detail) return "Błąd pobierania danych";
    const sanitize = (text) => {
      // Komunikaty o awarii technicznego magazynu danych (Cloudflare R2 / Parquet)
      // nie mają trafiać do użytkownika w tej formie — w aplikacji widocznym
      // źródłem danych jest wyłącznie Rejestr Cen Nieruchomości – geoportal.gov.pl.
      const technicalPattern = /cloudflare|r2[_\s]|bucket|parquet|endpoint|duckdb|\.aws|s3v4/i;
      if (technicalPattern.test(text)) {
        return "Tymczasowy problem z przygotowaniem danych z Rejestru Cen Nieruchomości. Spróbuj ponownie za chwilę.";
      }
      return text;
    };
    if (typeof detail === "string") return sanitize(detail);
    if (Array.isArray(detail)) {
      return detail.map(item => {
        if (!item) return "";
        if (typeof item === "string") return sanitize(item);
        const loc = Array.isArray(item.loc) ? item.loc.join(".") : "";
        const msg = sanitize(item.msg || item.message || JSON.stringify(item));
        return loc ? `${loc}: ${msg}` : msg;
      }).filter(Boolean).join("; ");
    }
    if (typeof detail === "object") {
      return sanitize(detail.msg || detail.message || JSON.stringify(detail));
    }
    return sanitize(String(detail));
  }

  function isBuiltLandModule() {
    return $("layer")?.value === "dzialki" && $("land_record_mode")?.value === "built_land";
  }

  function unitPriceValue(record) {
    const active = record?.rate_class === "confirmed"
      || (record?.rate_class === "unconfirmed" && $("includeTentative")?.checked);
    return active ? record.comparable_rate : null;
  }

  function unitPriceQuality(record) {
    return record?.rate_class ? rateReason(record) || rateLabel(record) : "";
  }

  function buildingAreaBasisLabel(record) {
    if (record?.unit_price_basis === "act_price_over_buildings") return "łącznej pow. użytkowej budynków";
    if (record?.building_area_basis === "usable") return "pow. użytkowej budynków podanej w RCN";
    if (record?.building_area_basis === "estimated_footprint_floors") {
      return "szacowanej pow. kondygnacji (to nie jest pow. użytkowa)";
    }
    return "powierzchni porównawczej";
  }

  function buildingUnitPriceDescription(record) {
    const value = unitPriceValue(record);
    return value != null
      ? `Pomocnicza cena/m² ${buildingAreaBasisLabel(record)} (z gruntem): ${fmtMoney(value)}`
      : `Cena/m² nieobliczona: ${escapeHtml(unitPriceQuality(record) || "brak kompletnych danych")}`;
  }

  function builtLandAreaDetails(record, separator = "<br>") {
    const lines = [];
    const total = asFiniteNumber(record?.building_count);
    const areaCount = asFiniteNumber(record?.building_area_count) || 0;
    const footprintCount = asFiniteNumber(record?.building_footprint_count) || 0;
    const estimatedCount = asFiniteNumber(record?.building_estimated_area_count) || 0;
    if (asFiniteNumber(record?.building_area) > 0) {
      lines.push(`Pow. użytk. RCN: ${fmtNum(record.building_area)} m²${record.building_area_complete ? "" : ` (dane dla ${areaCount}/${total || "?"} budynków)`}`);
    }
    if (asFiniteNumber(record?.building_footprint_area) > 0) {
      lines.push(`Pow. zabudowy: ${fmtNum(record.building_footprint_area)} m²${total != null && footprintCount < total ? ` (dane dla ${footprintCount}/${total} budynków)` : ""}`);
    }
    if (record?.building_floor_counts) {
      lines.push(`Kondygnacje nadziemne kolejnych budynków: ${escapeHtml(record.building_floor_counts)}`);
    }
    if (asFiniteNumber(record?.building_estimated_area) > 0) {
      lines.push(`Szac. pow. kondygnacji: ${fmtNum(record.building_estimated_area)} m²${record.building_estimated_area_complete ? "" : ` (niepełne: ${estimatedCount}/${total || "?"} budynków)`}; to nie jest pow. użytkowa`);
    }
    return lines.join(separator);
  }

  function currentUnitPriceLabel() {
    return $("layer")?.value === "dzialki"
      ? (($("land_record_mode")?.value === "built_land")
        ? "Średnia pomocnicza cena/m² (z gruntem)"
        : "Średnia cena/m² gruntu niezabudowanego")
      : "Średnia cena/m²";
  }

  function updateModulePresentation(module) {
    const built = module === "grunt_zabudowany";
    const unbuilt = module === "grunt_niezabudowany";
    const setText = (id, value) => { const element = $(id); if (element) element.textContent = value; };
    setText("priceChartTitle", built ? "Dynamika pomocniczej ceny/m² powierzchni porównawczej" : (unbuilt ? "Dynamika cen gruntu za m² w czasie" : "Dynamika cen/m² w czasie"));
    setText("histChartTitle", built ? "Rozkład pomocniczej ceny/m² powierzchni porównawczej" : (unbuilt ? "Histogram ceny gruntu za m²" : "Histogram ceny/m²"));
    setText("histChartNote", built
      ? "Wskaźnik dzieli cenę całej transakcji (grunt + budynki) przez kompletną powierzchnię użytkową z RCN, jeśli jest dostępna. W przeciwnym razie może użyć szacunku: powierzchnia zabudowy × liczba kondygnacji nadziemnych. Ten szacunek nie jest powierzchnią użytkową. Oś X: zł/m², oś Y: liczba transakcji."
      : (unbuilt ? "Histogram pokazuje rozkład cen gruntu za 1 m². Oś X: przedziały ceny gruntu/m². Oś Y: liczba transakcji." : "Histogram pokazuje, ile transakcji mieści się w kolejnych przedziałach ceny za 1 m². Oś X: przedziały ceny/m². Oś Y: liczba transakcji."));
    setText("transactionsTitle", built ? "Transakcje grunt + budynki" : "Transakcje");
    setText("subjectAreaFieldLabel", built ? "Powierzchnia gruntu analizowanej nieruchomości (m²)" : (unbuilt ? "Powierzchnia działki analizowanej (m²)" : "Powierzchnia analizowana m²"));
    setText("subjectValueFieldLabel", built ? "Cena całej nieruchomości analizowanej" : "Wartość analizowanej nieruchomości");
    $("subject_building_area")?.closest("label")?.classList.toggle("hidden", !built);
    setText("similarModuleNote", built
      ? "Dopasowanie powierzchni porównuje sumę powierzchni działek. Cena/m² używa kompletnej pow. użytkowej RCN, a gdy jej brak — szacunku z pow. zabudowy i kondygnacji nadziemnych. Szacunek nie jest pow. użytkową; cena obejmuje grunt."
      : (unbuilt ? "Dopasowanie powierzchni i cena/m² dotyczą powierzchni działki." : ""));
  }

  function firstDefined(...values) {
    for (const v of values) {
      if (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v))) return Number(v);
    }
    return null;
  }

  let resultQuery = "";
  let exportingWord = false;
  let renderedQuery = "";
  let baseRecords = [];
  let similarMode = false;
  let lastRecords = [];
  let lastAnalysis = selectRcnRates([]);
  let lastDiagnostics = null;
  let activeDatePresetMonths = null;
  // Bufor krótkotrwały: pozwala na zmianę samego zakresu dat (np. 24 -> 12 miesięcy,
  // i z powrotem) bez ponownego pobierania danych z serwera, jeśli wynik dla tego
  // zestawu filtrów (poza datą) już mamy — albo w aktualnie pobranych danych,
  // albo z niedawnego wcześniejszego wyszukiwania.
  let lastFetchDateFrom = null;
  let lastFetchDateTo = null;
  let lastFetchQuery = null;
  let searchResultsCache = [];
  const SEARCH_CACHE_MAX_ENTRIES = 6;
  const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
  let map, markersLayer, radiusLayer, polygonLayer, analysisMarkerLayer, priceChart, histChart;
  let unmountMapLayers;
  let analysisCenter = null;
  let polygonPoints = [];
  let polygonClosed = false;
  let selectedPlace = null;
  let cityChangedManually = false;
  let markerClickInProgress = false;
  let sortState = { key: null, dir: 1 };
  let excludedTransactionKeys = new Set();
  let selectedKeys = new Set();
  let pointMenu;
  const dayList = [];

  function scheduleVisualRefresh() {
    // Leaflet i Chart.js czasem nie przeliczają szerokości po przełączeniu modułu
    // albo po wielokrotnym odświeżaniu wyników. Kilka odświeżeń w krótkich odstępach
    // usuwa szary pas na mapie i rozjechane proporcje wykresów.
    if (root.isConnected === false) return;
    const refresh = () => {
      if (root.isConnected === false) return;
      try { if (map) map.invalidateSize(true); } catch (e) {}
      try { if (priceChart) priceChart.resize(); } catch (e) {}
      try { if (histChart) histChart.resize(); } catch (e) {}
    };
    later(refresh, 60);
    later(refresh, 320);
    later(refresh, 900);
  }

  function setupResizeObservers() {
    const refresh = () => scheduleVisualRefresh();
    window.addEventListener("resize", refresh, { signal });
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(refresh);
      signal.addEventListener("abort", () => ro.disconnect(), { once: true });
      ["map", "priceChart", "histChart"].forEach(id => {
        const el = $(id);
        if (el) ro.observe(el);
      });
      const main = root.querySelector(".results");
      if (main) ro.observe(main);
    }
  }

  function initDaySlider() {
    const start = new Date(2004, 0, 1);
    const end = new Date();
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    dayList.length = 0;
    const cur = new Date(start);
    while (cur <= end) {
      dayList.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }
    const max = dayList.length - 1;
    $("date_start_idx").min = 0;
    $("date_start_idx").max = max;
    $("date_start_idx").step = 1;
    $("date_end_idx").min = 0;
    $("date_end_idx").max = max;
    $("date_end_idx").step = 1;
    $("date_start_idx").value = Math.max(0, max - 365 * 6); // domyślnie ok. ostatnie 6 lat
    $("date_end_idx").value = max;
    updateDateRange();
  }

  function dateISO(d) {
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${month}-${day}`;
  }

  function dateLabel(d) {
    return d.toLocaleDateString("pl-PL", { day: "numeric", month: "2-digit", year: "numeric" });
  }

  function parseISODate(value) {
    if (!value) return null;
    const [y, m, d] = value.split("-").map(Number);
    if (!y || !m || !d) return null;
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return dt;
  }

  function findDayIndexForDate(d) {
    if (!dayList.length || !d) return 0;
    const t = d.getTime();
    const start = dayList[0].getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const idx = Math.round((t - start) / dayMs);
    return Math.max(0, Math.min(dayList.length - 1, idx));
  }

  function applyDatePreset(months) {
    activeDatePresetMonths = months;
    $("last12").checked = months === 12;
    $("last24").checked = months === 24;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const from = new Date(today);
    from.setMonth(from.getMonth() - months);
    const a = findDayIndexForDate(from);
    const b = findDayIndexForDate(today);
    $("date_start_idx").value = a;
    $("date_end_idx").value = b;
    $("date_from").value = dateISO(dayList[a]);
    $("date_to").value = dateISO(dayList[b]);
    $("dateRangeLabel").textContent = `${dateLabel(dayList[a])} → ${dateLabel(dayList[b])}`;
    updateDateRangeTrack(a, b);
  }

  function clearDatePreset() {
    activeDatePresetMonths = null;
    if ($("last12")) $("last12").checked = false;
    if ($("last24")) $("last24").checked = false;
  }

  function updateDateRange() {
    if (activeDatePresetMonths) {
      applyDatePreset(activeDatePresetMonths);
      return;
    }
    let a = Number($("date_start_idx").value);
    let b = Number($("date_end_idx").value);
    if (a > b) [a, b] = [b, a];
    const from = dayList[a];
    const to = dayList[b];
    $("date_from").value = dateISO(from);
    $("date_to").value = dateISO(to);
    $("dateRangeLabel").textContent = `${dateLabel(from)} → ${dateLabel(to)}`;
    updateDateRangeTrack(a, b);
  }

  function updateDateRangeFromInputs() {
    clearDatePreset();
    const from = parseISODate($("date_from").value);
    const to = parseISODate($("date_to").value);
    if (!from || !to) return;
    let a = findDayIndexForDate(from);
    let b = findDayIndexForDate(to);
    if (a > b) [a, b] = [b, a];
    $("date_start_idx").value = a;
    $("date_end_idx").value = b;
    updateDateRange();
  }

  function updateDateRangeTrack(a, b) {
    const max = Number($("date_start_idx").max || 1);
    const left = max ? Math.min(a, b) / max * 100 : 0;
    const right = max ? Math.max(a, b) / max * 100 : 100;
    const el = $("dateRangeControl");
    if (el) {
      el.style.setProperty("--range-left", `${left}%`);
      el.style.setProperty("--range-right", `${right}%`);
    }
  }

  function getAreaMode() {
    const mode = $("area_mode")?.value || "none";
    return ["none", "radius", "polygon"].includes(mode) ? mode : "none";
  }

  function setAreaMode(mode) {
    const safe = ["none", "radius", "polygon"].includes(mode) ? mode : "none";
    if ($("area_mode")) $("area_mode").value = safe;
    if ($("use_radius")) $("use_radius").checked = safe === "radius";
    updateAreaModeUI();
  }

  function updateAreaModeUI() {
    const mode = getAreaMode();
    const radiusControls = $("radiusControls");
    const polygonControls = $("polygonControls");
    if (radiusControls) radiusControls.style.display = mode === "radius" ? "block" : "none";
    if (polygonControls) polygonControls.classList.toggle("hidden", mode !== "polygon");
    if ($("radius_m")) $("radius_m").disabled = mode !== "radius";
    if ($("use_radius")) $("use_radius").checked = mode === "radius";
    if ($("areaModeLabel")) {
      $("areaModeLabel").textContent = mode === "radius"
        ? "promień"
        : mode === "polygon"
          ? (polygonClosed ? `${polygonPoints.length} pkt — zamknięty` : `${polygonPoints.length} pkt`)
          : "bez ograniczenia";
    }
    drawSpatialOverlay();
  }

  function updateRadiusLabel() {
    $("radiusLabel").textContent = `${$("radius_m").value} m`;
  }

  function polygonParam() {
    if (!polygonClosed || polygonPoints.length < 3) return "";
    return polygonPoints.map(p => `${Number(p.lat).toFixed(7)},${Number(p.lon).toFixed(7)}`).join("|");
  }

  function polygonCenter() {
    if (!polygonPoints.length) return null;
    const lat = polygonPoints.reduce((s, p) => s + p.lat, 0) / polygonPoints.length;
    const lon = polygonPoints.reduce((s, p) => s + p.lon, 0) / polygonPoints.length;
    return { lat, lon };
  }

  function isCloseToFirstPolygonPoint(lat, lon) {
    if (polygonPoints.length < 3) return false;
    const first = polygonPoints[0];
    return haversine(lat, lon, first.lat, first.lon) <= 35;
  }

  function closePolygon() {
    polygonClosed = true;
    const center = polygonCenter();
    if (center) analysisCenter = center;
    drawPolygonOverlay();
    scheduleSpatialAutoSearch("Zamknięto dowolny obszar.");
  }


  function isValidPolandPoint(lat, lon) {
    const la = Number(lat), lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= 48 && la <= 56.5 && lo >= 13 && lo <= 26.5;
  }

  function pointInPolygon(lat, lon, points) {
    if (!points || points.length < 3) return true;
    const x = Number(lon), y = Number(lat);
    let inside = false;
    let j = points.length - 1;
    for (let i = 0; i < points.length; i++) {
      const xi = Number(points[i].lon), yi = Number(points[i].lat);
      const xj = Number(points[j].lon), yj = Number(points[j].lat);
      const intersect = ((yi > y) !== (yj > y)) &&
        (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
      j = i;
    }
    return inside;
  }

  function applyPolygonFilter(records) {
    if (getAreaMode() !== "polygon" || !polygonClosed || polygonPoints.length < 3) return records;
    return records.filter(r => isValidPolandPoint(r.lat, r.lon) && pointInPolygon(Number(r.lat), Number(r.lon), polygonPoints));
  }

  let polygonShapeLayer = null;

  function drawPolygonOverlay() {
    if (!polygonLayer) return;
    polygonLayer.clearLayers();
    polygonShapeLayer = null;
    if (!polygonPoints.length) {
      if ($("polygonStatus")) $("polygonStatus").textContent = "Klikaj dowolną liczbę punktów na mapie. Obszar zamkniesz, klikając ponownie pierwszy punkt.";
      if ($("areaModeLabel")) $("areaModeLabel").textContent = "0 pkt";
      return;
    }
    const latlngs = polygonPoints.map(p => [p.lat, p.lon]);
    if (polygonClosed && polygonPoints.length >= 3) {
      const areaPoly = L.polygon(latlngs, {
        color: "#7c3aed",
        weight: 3,
        fillColor: "#7c3aed",
        fillOpacity: 0.14,
        interactive: false
      }).addTo(polygonLayer);
      if (areaPoly.bringToBack) areaPoly.bringToBack();
      polygonShapeLayer = areaPoly;
    } else {
      const areaLine = L.polyline(latlngs, { color: "#7c3aed", weight: 3, dashArray: "7 7", interactive: false }).addTo(polygonLayer);
      if (areaLine.bringToBack) areaLine.bringToBack();
      polygonShapeLayer = areaLine;
    }
    polygonPoints.forEach((p, idx) => {
      const isFirst = idx === 0;
      if (polygonClosed && polygonPoints.length >= 3) {
        // Obszar domknięty: punkty stają się przeciągalne, żeby dało się zmienić
        // kształt bez konieczności rysowania od nowa — analogicznie do suwaka promienia.
        const dotStyle = isFirst
          ? "width:18px;height:18px;border-radius:50%;background:#ffffff;border:3px solid #111827;cursor:grab;box-shadow:0 1px 3px rgba(0,0,0,.35);"
          : "width:14px;height:14px;border-radius:50%;background:#ffffff;border:2px solid #7c3aed;cursor:grab;box-shadow:0 1px 3px rgba(0,0,0,.35);";
        const icon = L.divIcon({
          className: "polygon-vertex-icon",
          html: `<div style="${dotStyle}"></div>`,
          iconSize: [isFirst ? 18 : 14, isFirst ? 18 : 14],
          iconAnchor: [isFirst ? 9 : 7, isFirst ? 9 : 7],
        });
        const vertexMarker = L.marker([p.lat, p.lon], { icon, draggable: true }).addTo(polygonLayer);
        vertexMarker.bindTooltip(isFirst ? "1" : String(idx + 1), { permanent: true, direction: "top", offset: [0, -8], className: "polygon-point-label" });
        vertexMarker.on("drag", (ev) => {
          const ll = ev.target.getLatLng();
          polygonPoints[idx] = { lat: ll.lat, lon: ll.lng };
          if (polygonShapeLayer) polygonShapeLayer.setLatLngs(polygonPoints.map(pp => [pp.lat, pp.lon]));
        });
        vertexMarker.on("dragend", () => {
          $("status").textContent = "Zmieniono kształt obszaru — odświeżam wynik...";
          scheduleSpatialAutoSearch("Zmieniono kształt obszaru — odświeżam wynik...");
        });
      } else {
        const firstVertexCanClose = isFirst && polygonPoints.length >= 3;
        const pointMarker = L.circleMarker([p.lat, p.lon], {
          radius: isFirst ? 8 : 6,
          color: isFirst ? "#111827" : "#7c3aed",
          fillColor: "#ffffff",
          fillOpacity: 1,
          weight: isFirst ? 3 : 2,
          className: firstVertexCanClose ? "rcn-polygon-close" : "",
          interactive: firstVertexCanClose,
          bubblingMouseEvents: false,
        }).bindTooltip(isFirst ? "1 / zamknij" : String(idx + 1), { permanent: true, direction: "center", className: "polygon-point-label" }).addTo(polygonLayer);
        if (firstVertexCanClose) pointMarker.on("click", closePolygon);
      }
    });
    if ($("polygonStatus")) {
      if (polygonClosed) {
        $("polygonStatus").textContent = `Obszar zamknięty. Liczba punktów ${polygonPoints.length}. Przeciągnij punkt, aby zmienić kształt.`;
      } else if (polygonPoints.length >= 3) {
        $("polygonStatus").textContent = `Dodano ${polygonPoints.length} pkt. Możesz dodać kolejne albo kliknąć pierwszy punkt, aby zamknąć obszar.`;
      } else {
        $("polygonStatus").textContent = `Dodano ${polygonPoints.length} pkt. Dodaj jeszcze ${3 - polygonPoints.length}, a potem zamknij obszar kliknięciem pierwszego punktu.`;
      }
    }
    if ($("areaModeLabel")) $("areaModeLabel").textContent = polygonClosed ? `${polygonPoints.length} pkt — zamknięty` : `${polygonPoints.length} pkt`;
  }

  function drawSpatialOverlay() {
    if (radiusLayer) radiusLayer.clearLayers();
    if (analysisMarkerLayer) analysisMarkerLayer.clearLayers();
    if (getAreaMode() === "radius" && analysisCenter) drawAnalysisOverlay(analysisCenter);
    if (getAreaMode() === "polygon") drawPolygonOverlay();
  }

  function scheduleSpatialAutoSearch(reason = "Zmieniono obszar analizy.") {
    // Od wersji 5.3.4: żadna zmiana obszaru na mapie (promień, dowolny obszar,
    // klik ustawiający punkt) nie uruchamia już automatycznie nowego zapytania
    // do serwera. Jeśli mamy już dane z ostatniego wyszukiwania (baseRecords),
    // od razu doprecyzowujemy widok lokalnie w przeglądarce (dlatego zmniejszenie
    // promienia wygląda na natychmiastowe — to czysto lokalne przefiltrowanie,
    // bez nowego zapytania). Bez wcześniejszych danych trzeba kliknąć „Szukaj”.
    if (baseRecords.length > 0) {
      refreshFromBaseRecords();
      $("status").textContent = `${reason} Kliknij „Szukaj”, aby pobrać pełne dane dla nowego obszaru z serwera.`;
    } else {
      $("status").textContent = `${reason} Kliknij „Szukaj”, aby pobrać dane.`;
    }
  }


  function applyDateFilter(records) {
    const from = $("date_from")?.value || "";
    const to = $("date_to")?.value || "";
    if (!from && !to) return records;
    return records.filter(r => {
      const d = r?.date || "";
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  }

  function queryExcludingDate() {
    const p = new URLSearchParams(makeBaseParams());
    p.delete("date_from");
    p.delete("date_to");
    return p.toString();
  }

  function pruneSearchResultsCache() {
    const now = Date.now();
    searchResultsCache = searchResultsCache.filter(e => now - e.timestamp < SEARCH_CACHE_TTL_MS);
  }

  function scheduleDateRangeChange(reason = "Zmieniono zakres dat.") {
    const newFrom = $("date_from")?.value || "";
    const newTo = $("date_to")?.value || "";
    const key = queryExcludingDate();

    // Dane już pobrane (baseRecords) obejmują żądany zakres — filtrujemy lokalnie,
    // bez żadnego zapytania do serwera.
    if (baseRecords.length > 0 && lastFetchQuery === key &&
        (!lastFetchDateFrom || !newFrom || lastFetchDateFrom <= newFrom) &&
        (!lastFetchDateTo || !newTo || lastFetchDateTo >= newTo)) {
      refreshFromBaseRecords();
      $("status").textContent = `${reason} Przefiltrowano lokalnie (dane już pobrane, bez nowego zapytania do serwera).`;
      return;
    }

    // Mamy to w krótkotrwałej pamięci z niedawnego wcześniejszego wyszukiwania
    // (np. wróciłeś z 12 na 24 miesiące, a 24 miesiące były już wcześniej pobrane).
    pruneSearchResultsCache();
    const cached = searchResultsCache.find(e => e.key === key &&
      (!e.dateFrom || !newFrom || e.dateFrom <= newFrom) &&
      (!e.dateTo || !newTo || e.dateTo >= newTo));
    if (cached) {
      baseRecords = cached.records;
      lastFetchDateFrom = cached.dateFrom;
      lastFetchDateTo = cached.dateTo;
      lastFetchQuery = cached.key;
      lastDiagnostics = cached.diagnostics;
      resultQuery = cached.query;
      const minsAgo = Math.round((Date.now() - cached.timestamp) / 60000);
      refreshFromBaseRecords();
      $("status").textContent = `${reason} Przywrócono z pamięci (pobrane ${minsAgo < 1 ? "przed chwilą" : minsAgo + " min temu"}, bez nowego zapytania do serwera).`;
      return;
    }

    // Ten zakres/zestaw filtrów nie był jeszcze pobrany — potrzebne kliknięcie „Szukaj”.
    scheduleFilterAutoSearch(reason);
  }

  function scheduleFilterAutoSearch(reason = "Zmieniono filtr.") {
    // Od wersji 5.2.4 zwykłe filtry nie uruchamiają pobierania automatycznie.
    // Użytkownik ma jasno widzieć, że wynik zmieni się dopiero po kliknięciu „Szukaj”.
    $("status").textContent = `${reason} Kliknij „Szukaj”, aby odświeżyć wynik.`;
  }



  function updateSubjectAreaFilterMode() {
    const mode = $("subject_area_filter_mode")?.value || "tolerance";
    const tol = $("areaToleranceBox");
    const range = $("subjectAreaRangeBox");
    if (tol) tol.classList.toggle("hidden", mode !== "tolerance");
    if (range) range.classList.toggle("hidden", mode !== "range");
  }


  function initMap() {
    const { center, zoom } = (shared && locationMapView(location?.point)) || POLAND_VIEW;
    map = L.map($("map"), { ...MAP_ZOOM_OPTIONS, trackResize: false })
      .setView(center, zoom);
    enablePreciseMapZoom(map);
    fitOpenMapPopup(map);
    if (!demo) unmountMapLayers = mountMapLayerPanel($("rcn-map-layers"), map, L);
    markersLayer = L.layerGroup().addTo(map);
    radiusLayer = L.layerGroup().addTo(map);
    polygonLayer = L.layerGroup().addTo(map);
    analysisMarkerLayer = L.layerGroup().addTo(map);
    pointMenu = mountPointMenu(root, {
      signal,
      label: r => [r.date, r.unit_number && "lok. " + r.unit_number, fmtArea(asFiniteNumber(r.area)), fmtMoney(r.price)].filter(Boolean).join(" · "),
      onSkip(records) {
        records.forEach(r => excludedTransactionKeys.add(recordKey(r)));
        map.closePopup();
        refreshFromBaseRecords({ keepView: true });
      },
      onSimilar(records) {
        const added = similarQueue.add(records.map(r => similarItem(r, JSON.stringify([r.transaction_id ?? r.id ?? "", r.local_id ?? "", r.date, r.price]))));
        $("status").textContent = added ? "Dodano do rozkładu nieruchomości podobnych: " + recordPlace(records[0]) + (added > 1 ? " (" + added + ")" : "") + "."
          : "Ta transakcja jest już w rozkładzie nieruchomości podobnych.";
      },
    });
    for (const type of ["movestart", "zoomstart"]) map.on(type, () => pointMenu.close());
    setupResizeObservers();
    map.on("click", (e) => {
      if (markerClickInProgress) { markerClickInProgress = false; return; }
      const mode = getAreaMode();
      if (mode !== "polygon" && mode !== "radius") return;
      selectedPlace = null;
      cityChangedManually = false;
      if ($("street")) $("street").value = "";
      if (mode === "polygon") {
        const clicked = { lat: e.latlng.lat, lon: e.latlng.lng };
        if (polygonClosed) {
          polygonPoints = [clicked];
          polygonClosed = false;
          analysisCenter = clicked;
          drawPolygonOverlay();
          $("status").textContent = "Rozpoczęto nowy dowolny obszar. Dodawaj punkty i zamknij go kliknięciem pierwszego punktu.";
          reverseGeocodeAnalysisCenter();
          return;
        }
        if (isCloseToFirstPolygonPoint(clicked.lat, clicked.lon)) {
        closePolygon();
          return;
        }
        polygonPoints.push(clicked);
        if (!analysisCenter) {
          analysisCenter = clicked;
          reverseGeocodeAnalysisCenter();
        } else {
          const c = polygonCenter();
          if (c) analysisCenter = c;
        }
        drawPolygonOverlay();
        $("status").textContent = polygonPoints.length >= 3
          ? "Możesz dodać kolejne punkty albo kliknąć pierwszy punkt, aby zamknąć obszar."
          : "Dodaj co najmniej 3 punkty, a potem zamknij obszar kliknięciem pierwszego punktu.";
        return;
      }
      analysisCenter = { lat: e.latlng.lat, lon: e.latlng.lng };
      drawAnalysisOverlay(analysisCenter);
      scheduleSpatialAutoSearch("Ustawiono punkt promienia — odświeżam wynik...");
      reverseGeocodeAnalysisCenter();
    });
  }

  function params() {
    return makeBaseParams();
  }



  function drawAnalysisOverlay(centerObj = null) {
    if (!radiusLayer || !analysisMarkerLayer || getAreaMode() !== "radius") return;
    radiusLayer.clearLayers();
    analysisMarkerLayer.clearLayers();
    const center = centerObj || analysisCenter;
    if (!center) return;
    const latlng = L.latLng(center.lat, center.lon);
    const radius = Number($("radius_m").value || 800);
    L.circle(latlng, {
      radius,
      color: "#f39c12",
      weight: 2.5,
      dashArray: "8 8",
      fillColor: "#f39c12",
      fillOpacity: 0.10,
      interactive: false
    }).addTo(radiusLayer);
    L.marker(latlng).bindPopup("Punkt analizy — promień liczony od tego miejsca", mapPopupOptions(map)).addTo(analysisMarkerLayer);
  }

  async function reverseGeocodeAnalysisCenter() {
    if (!analysisCenter) return;
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${analysisCenter.lat}&lon=${analysisCenter.lon}&zoom=10&addressdetails=1`;
      const r = await fetch(url, { headers: { "Accept": "application/json" } });
      if (!r.ok) return;
      const data = await r.json();
      const a = data.address || {};
      const city = a.city || a.town || a.village || a.municipality || a.county || "";
      if (city && !$('teryt')?.value.trim()) {
        // Miejscowość w aplikacji musi pochodzić z listy podpowiedzi TERYT.
        // Reverse geocoding z mapy jest tylko informacją pomocniczą i nie nadpisuje pola miasta.
        $("status").textContent = `Punkt na mapie leży w pobliżu: ${city}. Wybierz miejscowość z listy podpowiedzi, aby odświeżyć dane.`;
      }
    } catch (e) {
      // Geokodowanie jest pomocnicze; brak odpowiedzi nie blokuje pracy aplikacji.
    }
  }


  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (x) => x * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  }

  function getCenter(records) {
    const pts = records.filter(r => isValidPolandPoint(r.lat, r.lon)).map(r => ({...r, lat: Number(r.lat), lon: Number(r.lon), price_m2: unitPriceValue(r), price: asFiniteNumber(r.price), area: asFiniteNumber(r.area)}));
    if (!pts.length) return null;
    const lat = pts.reduce((s, r) => s + r.lat, 0) / pts.length;
    const lon = pts.reduce((s, r) => s + r.lon, 0) / pts.length;
    return { lat, lon };
  }

  function medianOf(vals) {
    if (!vals.length) return null;
    const a = [...vals].sort((x,y) => x-y);
    const mid = Math.floor(a.length / 2);
    return a.length % 2 ? a[mid] : (a[mid-1] + a[mid]) / 2;
  }


  function getSubjectValue() {
    const el = $("subject_value");
    const v = el ? Number(el.value || 0) : 0;
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  // Filtry zależne od modułu: Lokale → „Funkcja lokalu”; Grunt niezabudowany → „Sposób użytkowania”;
  // Grunt zabudowany → „Rodzaj budynku”. Nieużywane filtry są ukrywane i zerowane, żeby stara
  // wartość nie wpływała po cichu na wyszukiwanie w innym module.
  function setModuleSpecificFilters(module) {
    const show = (id, on) => $(id)?.classList.toggle("hidden-control", !on);
    show("functionWrap", module === "lokale");
    show("landUseWrap", module === "grunt_niezabudowany");
    show("buildingTypeWrap", module === "grunt_zabudowany");
    if (module !== "grunt_niezabudowany" && $("land_use")) $("land_use").value = "";
    if (module !== "grunt_zabudowany" && $("building_type")) $("building_type").value = "";

    // W obu modułach gruntowych dostępne są tylko prawa do gruntu:
    // własność gruntu i użytkowanie wieczyste. Prawa lokalu/budynku nie pasują
    // do analizy gruntu zabudowanego ani niezabudowanego.
    // „Wszystkie” pozostaje i obejmuje oba prawa do gruntu.
    const right = $("right");
    const landModule = module === "grunt_niezabudowany" || module === "grunt_zabudowany";
    if (right) {
      const landRights = new Set(["", "wlasnoscNieruchomosciGruntowej", "uzytkowanieWieczyste"]);
      for (const option of right.options) {
        const restricted = landModule && !landRights.has(option.value);
        option.hidden = restricted;
        option.disabled = restricted;
      }
      if (landModule && right.selectedOptions[0]?.disabled) {
        right.value = "";
      }
    }
  }

  function makeBaseParams() {
    updateDateRange();
    const p = new URLSearchParams();
    for (const id of ["layer", "property_kind", "land_record_mode", "city", "teryt", "street", "market", "right", "function", "date_from", "date_to"]) {
      const el = $(id);
      if (!el) continue;
      const val = el.value.trim();
      if (val !== "") p.set(id, val);
    }
    if (shared && $("layer").value === "lokale" && $("whole_place").checked) p.delete("street");
    // Filtry modułów gruntowych wysyłamy tylko w ich module.
    const landMode = $("land_record_mode")?.value || "";
    if ($("layer")?.value === "dzialki") {
      if (landMode === "unbuilt_land" && $("land_use")?.value) p.set("land_use", $("land_use").value);
      if (landMode === "built_land" && $("building_type")?.value) p.set("building_type", $("building_type").value);
    }
    // Pow./Cena od-do to pola współdzielone z modułem Grunty — dla Lokali są ukryte
    // w interfejsie i celowo pomijane (zastąpione modułem "Znajdź podobne").
    if ($("layer")?.value === "dzialki") {
      for (const id of ["area_min", "area_max", "price_min", "price_max"]) {
        const el = $(id);
        if (!el) continue;
        const val = el.value.trim();
        if (val !== "") p.set(id, val);
      }
    }
    // Pola „Nieruchomość analizowana” (powierzchnia/wartość/cena m² analizowanej,
    // tolerancje, wagi podobieństwa) dotyczą wyłącznie „Znajdź podobne” — ogólne
    // wyszukiwanie („Szukaj”) ich celowo nie wysyła i nie jest przez nie ograniczane.
    if (similarMode) {
      for (const id of ["subject_area", "subject_value", "subject_area_filter_mode", "subject_area_min", "subject_area_max", "area_tolerance", "price_m2_min", "price_m2_max", "w_area", "w_location", "w_market"]) {
        const el = $(id);
        if (!el) continue;
        const val = el.value.trim();
        if (val !== "") p.set(id, val);
      }
      p.set("subject_area_filter_mode", $("subject_area_filter_mode")?.value || "all");
    }
    p.set("similar_mode", similarMode ? "true" : "false");
    p.set("only_with_price", "true");
    p.set("exclude_outliers", $("layer")?.value === "lokale" && $("exclude_outliers")?.checked ? "true" : "false");
    const mode = getAreaMode();
    p.set("area_mode", mode);
    const placeCenter = analysisCenter || selectedPlace;
    if (mode === "radius" && placeCenter && isValidPolandPoint(placeCenter.lat, placeCenter.lon) && Number($("radius_m")?.value || 0) > 0) {
      p.set("use_radius", "true");
      p.set("center_lat", String(placeCenter.lat));
      p.set("center_lon", String(placeCenter.lon));
      p.set("radius_m", $("radius_m").value || "5000");
    } else {
      p.set("use_radius", "false");
      if (selectedPlace && isValidPolandPoint(selectedPlace.lat, selectedPlace.lon)) {
        p.set("center_lat", String(selectedPlace.lat));
        p.set("center_lon", String(selectedPlace.lon));
      }
    }
    if (mode === "polygon" && polygonClosed && polygonPoints.length >= 3) {
      p.set("polygon", polygonParam());
      const c = polygonCenter();
      if (c) {
        p.set("center_lat", String(c.lat));
        p.set("center_lon", String(c.lon));
      }
    }
    if (location && shared && $("gmina_mode").checked) {
      const gmina = location.canonicalGmina ?? location.gmina;
      p.set("area_admin_level", "gmina");
      p.set("gmina", gmina.name);
      p.set("powiat", location.powiat.name);
      p.set("voivodeship", location.voivodeship.name);
      p.set("gmina_teryt6", gmina.terc7.slice(0, 6));
      p.delete("city");
      p.delete("teryt");
      p.delete("street");
    } else if ($("gmina_mode")?.checked && $("gmina_gmina")?.value) {
      p.set("area_admin_level", "gmina");
      p.set("gmina", $("gmina_gmina").value);
      p.set("powiat", $("gmina_powiat")?.value || "");
      p.set("voivodeship", $("gmina_voivodeship")?.value || "");
      p.set("gmina_teryt6", $("gmina_gmina").selectedOptions[0]?.dataset.teryt6 || "");
      p.delete("city");
      p.delete("teryt");
    }
    return p.toString();
  }

  function calcClientStats(records, sample) {
    const pricesM2 = records.map(unitPriceValue).filter(v => v != null);
    const priceM2QualityCounts = {};
    records.forEach(r => {
      const value = unitPriceValue(r);
      const q = unitPriceQuality(r) || (value != null ? "policzona" : "brak");
      priceM2QualityCounts[q] = (priceM2QualityCounts[q] || 0) + 1;
    });
    const builtLand = isBuiltLandModule();
    const prices = records.map(r => asFiniteNumber(r.rate_price)).filter(v => v > 0);
    const { average: avg, median: med } = sample;
    const subjectArea = Number($("subject_area").value || 0);
    const byStreet = new Map();
    records.forEach(r => {
      const value = unitPriceValue(r);
      if (value == null) return;
      const st = r.street || "brak ulicy";
      if (!byStreet.has(st)) byStreet.set(st, []);
      byStreet.get(st).push(value);
    });
    function forGroup(vals) {
      const group = rcnSample(vals);
      return {
        count: group.count, avg_price_m2: group.average, median_price_m2: group.median,
        min_price_m2: group.min, max_price_m2: group.max, notice: group.notice,
      };
    }
    const streets = [...byStreet.entries()].map(([street, vals]) => ({ street, ...forGroup(vals) }))
      .sort((a,b) => b.count - a.count).slice(0, 50);

    const dated = records.map(r => ({ ...r, price_m2: unitPriceValue(r) }))
      .filter(r => typeof r.date === "string" && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(r.date) && r.price_m2 != null)
      .sort((a, b) => a.date.localeCompare(b.date));
    let trend = null;
    if (dated.length >= 6) {
      const half = Math.floor(dated.length / 2);
      const first = dated.slice(0, half).map(r => r.price_m2);
      const second = dated.slice(half).map(r => r.price_m2);
      const firstAvg = first.reduce((a,b)=>a+b,0) / first.length;
      const secondAvg = second.reduce((a,b)=>a+b,0) / second.length;
      trend = { first_avg_price_m2: firstAvg, second_avg_price_m2: secondAvg, percent: ((secondAvg-firstAvg)/firstAvg)*100, first_from: dated[0].date, first_to: dated[half-1].date, second_from: dated[half].date, second_to: dated[dated.length-1].date, first_count: first.length, second_count: second.length };
    }
    const monthlyMap = new Map();
    dated.forEach(r => {
      const m = r.date.slice(0,7);
      if (!monthlyMap.has(m)) monthlyMap.set(m, []);
      monthlyMap.get(m).push(r.price_m2);
    });
    const monthly_series = [...monthlyMap.entries()].sort().map(([month, vals]) => ({ month, ...forGroup(vals) }));
    const marketCounts = { pierwotny: 0, wtorny: 0, other: 0 };
    records.forEach(r => {
      marketCounts[marketKind(r.market)]++;
    });
    const marketTotal = marketCounts.pierwotny + marketCounts.wtorny + marketCounts.other;
    const market_distribution = {
      pierwotny: marketCounts.pierwotny,
      wtorny: marketCounts.wtorny,
      other: marketCounts.other,
      pierwotny_pct: marketTotal ? marketCounts.pierwotny / marketTotal * 100 : null,
      wtorny_pct: marketTotal ? marketCounts.wtorny / marketTotal * 100 : null,
    };

    const avgTransactionValue = sample.count >= 3 && prices.length ? prices.reduce((a,b)=>a+b,0) / prices.length : null;
    const transactionExtrema = sample.count >= 3 ? rateExtrema(prices) : { min: null, max: null };
    const estimated = !builtLand && subjectArea > 0 && avg
      ? { method: "avg_price_m2", by_avg: avg * subjectArea, low: avg * 0.8 * subjectArea, high: avg * 1.2 * subjectArea, by_median: med ? med * subjectArea : null }
      : null;
    const subjectValue = getSubjectValue();
    const referenceValue = estimated ? estimated.by_avg : null;
    const subjectDiffToEstimated = (subjectValue != null && referenceValue) ? subjectValue - referenceValue : null;
    const subjectDiffToEstimatedPct = (subjectDiffToEstimated != null && referenceValue) ? subjectDiffToEstimated / referenceValue * 100 : null;

    const areas = records.map(r => asFiniteNumber(r.rate_act && builtLand ? r.act_parcels_area_total_m2 : r.rate_area)).filter(v => v != null && v > 0);
    const areaExtrema = sample.count >= 3 ? rateExtrema(areas) : { min: null, max: null };
    const buildingAreas = records
      .filter(r => r.building_area_complete === true)
      .map(r => asFiniteNumber(r.building_area))
      .filter(v => v != null && v > 0);
    const buildingFootprints = records
      .filter(r => asFiniteNumber(r.building_count) > 0 && asFiniteNumber(r.building_footprint_count) === asFiniteNumber(r.building_count))
      .map(r => asFiniteNumber(r.building_footprint_area))
      .filter(v => v != null && v > 0);
    const estimatedBuildingAreas = records
      .filter(r => r.building_estimated_area_complete === true)
      .map(r => asFiniteNumber(r.building_estimated_area))
      .filter(v => v != null && v > 0);
    const usableBasisCount = records.filter(r => (r.building_area_basis === "usable" || r.unit_price_basis === "act_price_over_buildings") && unitPriceValue(r) != null).length;
    const estimatedBasisCount = records.filter(r => r.building_area_basis === "estimated_footprint_floors" && unitPriceValue(r) != null).length;
    const buildingCounts = records.map(r => asFiniteNumber(r.building_count)).filter(v => v != null && v > 0);
    const medianTransactionValue = sample.count >= 3 ? medianOf(prices) : null;

    return {
      count: records.length,
      price_m2_count: pricesM2.length,
      price_m2_quality_counts: priceM2QualityCounts,
      median_transaction_value: medianTransactionValue,
      avg_price_m2: avg,
      median_price_m2: med,
      min_price_m2: sample.min,
      max_price_m2: sample.max,
      min_area: areaExtrema.min,
      max_area: areaExtrema.max,
      avg_area: sample.count >= 3 && areas.length ? areas.reduce((a,b)=>a+b,0) / areas.length : null,
      building_area_count: buildingAreas.length,
      avg_building_area: sample.count >= 3 && buildingAreas.length ? buildingAreas.reduce((a,b)=>a+b,0) / buildingAreas.length : null,
      building_footprint_count: buildingFootprints.length,
      avg_building_footprint_area: sample.count >= 3 && buildingFootprints.length ? buildingFootprints.reduce((a,b)=>a+b,0) / buildingFootprints.length : null,
      building_estimated_area_count: estimatedBuildingAreas.length,
      avg_building_estimated_area: sample.count >= 3 && estimatedBuildingAreas.length ? estimatedBuildingAreas.reduce((a,b)=>a+b,0) / estimatedBuildingAreas.length : null,
      usable_basis_count: usableBasisCount,
      estimated_basis_count: estimatedBasisCount,
      avg_building_count: sample.count >= 3 && buildingCounts.length ? buildingCounts.reduce((a,b)=>a+b,0) / buildingCounts.length : null,
      streets,
      estimated,
      subject_value: subjectValue,
      avg_transaction_value: avgTransactionValue,
      min_transaction_value: transactionExtrema.min,
      max_transaction_value: transactionExtrema.max,
      subject_diff_to_avg_transaction: subjectDiffToEstimated,
      subject_diff_to_avg_transaction_pct: subjectDiffToEstimatedPct,
      trend,
      monthly_series,
      market_distribution,
    };
  }

  function applyRadiusFilter(records) {
    if (getAreaMode() !== "radius" || !$("use_radius").checked) return records;
    const center = analysisCenter || getCenter(records);
    const radius = Number($("radius_m").value || 0);
    if (!center || !radius) return records;
    return records
      .filter(r => isValidPolandPoint(r.lat, r.lon))
      .map(r => ({ ...r, distance_m: haversine(center.lat, center.lon, Number(r.lat), Number(r.lon)) }))
      .filter(r => Number.isFinite(r.distance_m) && r.distance_m <= radius);
  }

  function applySubjectAreaFilter(records) {
    const mode = $("subject_area_filter_mode")?.value || "all";
    if (mode === "all") return records;
    if (mode === "range") {
      const amin = Number($("subject_area_min")?.value || NaN);
      const amax = Number($("subject_area_max")?.value || NaN);
      if (!Number.isFinite(amin) && !Number.isFinite(amax)) return records;
      return records.filter(r => {
        const a = asFiniteNumber(r.area);
        if (!(a > 0)) return false;
        if (Number.isFinite(amin) && a < amin) return false;
        if (Number.isFinite(amax) && a > amax) return false;
        return true;
      });
    }

    const subjectArea = Number($("subject_area")?.value || NaN);
    const tolerance = Number($("area_tolerance")?.value || 20) / 100;
    if (!Number.isFinite(subjectArea) || subjectArea <= 0 || !Number.isFinite(tolerance)) return records;
    const amin = subjectArea * (1 - tolerance);
    const amax = subjectArea * (1 + tolerance);
    return records.filter(r => {
      const a = asFiniteNumber(r.area);
      return a > 0 && a >= amin && a <= amax;
    });
  }


  function refreshSubjectAreaFilter() {
    updateSubjectAreaFilterMode();
    if (!similarMode) {
      if (baseRecords.length) refreshFromBaseRecords();
      return;
    }
    if (baseRecords.length) {
      refreshFromBaseRecords();
    } else {
      $("status").textContent = "Zmieniono filtr powierzchni. Kliknij „Szukaj”, aby pobrać transakcje.";
    }
  }


  function activeCandidateRecords() {
    const records = applyPolygonFilter(applyRadiusFilter(applyDateFilter(baseRecords)));
    if (!similarMode) return records;
    const matches = applySubjectAreaFilter(records);
    const min = asFiniteNumber($("price_m2_min")?.value);
    const max = asFiniteNumber($("price_m2_max")?.value);
    if (min == null && max == null) return matches;
    return matches.filter((record) => {
      const rate = unitPriceValue(record);
      return rate != null && (min == null || rate >= min) && (max == null || rate <= max);
    });
  }

  function parametersForDisplayedResults() {
    const applied = new URLSearchParams(resultQuery);
    const current = new URLSearchParams(params());
    const spatial = ["area_mode", "use_radius", "center_lat", "center_lon", "radius_m", "polygon"];
    const similar = ["subject_area_filter_mode", "subject_area_min", "subject_area_max", "area_tolerance", "price_m2_min", "price_m2_max"];
    for (const key of [...spatial, ...(similarMode ? similar : [])]) {
      if (current.has(key)) applied.set(key, current.get(key));
      else applied.delete(key);
    }
    for (const [key, isNarrower] of [["date_from", (a, b) => a > b], ["date_to", (a, b) => a < b]]) {
      const value = current.get(key);
      if (value && (!applied.has(key) || isNarrower(value, applied.get(key)))) applied.set(key, value);
    }
    for (const key of ["subject_area", "subject_value", "w_area", "w_location", "w_market"]) {
      const value = $(key)?.value.trim();
      if (value) applied.set(key, value);
      else applied.delete(key);
    }
    return applied.toString();
  }


  function refreshFromBaseRecords({ keepView = false } = {}) {
    const candidates = activeCandidateRecords();
    const mode = activeModuleFromInputs();
    const visibleRecords = reviewRcnRows(candidates, mode);
    lastAnalysis = selectRcnRates(visibleRecords.filter(row => !excludedTransactionKeys.has(recordKey(row))),
      $("includeTentative").checked);
    lastRecords = lastAnalysis.records;
    renderedQuery = parametersForDisplayedResults();
    const stats = calcClientStats(lastRecords, lastAnalysis.active);
    renderQualification(lastAnalysis);
    renderStats(stats);
    renderRows(visibleRecords);
    renderStreets(stats.streets || []);
    const showResultsWithoutRates = !lastRecords.length && lastAnalysis.rows.length > 0;
    renderMap(showResultsWithoutRates ? lastAnalysis.rows : lastRecords,
      analysisCenter || selectedPlace || getCenter(visibleRecords.length ? visibleRecords : baseRecords),
      showResultsWithoutRates, keepView);
    renderCharts(lastRecords, stats);
    const d = lastDiagnostics || {};
    const isParquetSource = d.source_mode === "local_parquet" || d.source_mode === "r2_parquet";
    const sourceLabel = d.source_label || (isParquetSource ? "Rejestr Cen Nieruchomości – geoportal.gov.pl" : "WFS Geoportalu");
    const built = isBuiltLandModule();
    const subjectRateArea = Number($(built ? "subject_building_area" : "subject_area")?.value);
    combinedReport.save(location, "rcn", transactionReport(location, displayedReportParams(), stats, {
      property: $("layer").value === "dzialki" ? landModeLabel()
        : "lokale · funkcja " + ($("function").selectedOptions?.[0]?.textContent || "wszystkie"),
      rateLabel: currentUnitPriceLabel().replace(/^Średnia /, "Ceny transakcyjne · "),
      source: sourceLabel,
      demo,
      fallback: d.used_teryt_gmina_fallback === true,
      limited: d.wynik_ograniczony_limitem === true,
      analysis: lastAnalysis,
      records: lastRecords,
      subjectRate: subjectRateArea > 0 ? getSubjectValue() / subjectRateArea : null,
      built,
    }));
    const loadedCount = d.pobrano_zrodlo ?? d.pobrano_z_wfs;
    const limitNote = d.wynik_ograniczony_limitem ? ` Kandydatów przed limitem: ${d.kandydaci_przed_limitem}. Limit: ${d.limit_lokalnej_bazy}.` : "";
    const freshnessNote = d.plik_pobrany ? ` Plik danych pobrany: ${d.plik_pobrany}.` : "";
    const afterFilters = d.po_filtrach_ogolnych != null ? ` Po filtrach API: ${d.po_filtrach_ogolnych}.` : "";
    const diag = loadedCount != null ? `Pobrano z ${sourceLabel}: ${loadedCount}.${afterFilters}${limitNote}${freshnessNote}` : `Pobrano: ${baseRecords.length}.`;
    const manualCount = visibleRecords.length - lastAnalysis.rows.length;
    $("status").textContent = `${diag} W tabeli: ${visibleRecords.length}. W statystykach ceny/m²: ${stats.price_m2_count}. Pominięto ręcznie: ${manualCount}.`;
    const warning = $("rcn-scope-warning");
    warning.hidden = d.used_teryt_gmina_fallback !== true;
    warning.textContent = warning.hidden ? "" : "API rozszerzyło zakres z miejscowości na całą gminę. Wyniki mogą obejmować inne miejscowości.";
    renderAudit(lastDiagnostics, { received: baseRecords.length, visible: visibleRecords.length,
      selected: lastAnalysis.rows.length, rates: stats.price_m2_count });
  }


  function renderAudit(diagnostics, counts) {
    const panel = $("auditPanel");
    const body = $("auditTable")?.querySelector("tbody");
    if (!panel || !body) return;
    if (!diagnostics) {
      panel.style.display = "none";
      return;
    }
    const stages = [...(diagnostics.audit_stages || [])];
    if (counts) {
      const { received, visible, selected, rates } = counts;
      stages.push(
        { stage: "Filtry lokalne", before: received, after: visible, removed: received - visible,
          note: "Daty, promień, obszar rysowany i powierzchnia" },
        { stage: "Pominięcie ręczne", before: visible, after: selected, removed: visible - selected },
        { stage: "Stawki w statystykach", before: selected, after: rates, removed: selected - rates,
          note: "Kwalifikacja cen do obliczeń. Transakcje pozostają w tabeli." },
      );
    }
    body.innerHTML = stages.map(s => `
      <tr>
        <td>${escapeHtml(s.stage || "")}</td>
        <td>${escapeHtml(s.before ?? "")}</td>
        <td>${escapeHtml(s.after ?? "")}</td>
        <td>${escapeHtml(s.removed ?? "")}</td>
        <td>${escapeHtml(s.note || "")}</td>
      </tr>`).join("");
    const samples = diagnostics.sample_addresses || [];
    const extra = [];
    if (diagnostics.layer) extra.push(`warstwa: ${diagnostics.layer}`);
    if (diagnostics.tryb_dzialek) extra.push(`tryb działek: ${diagnostics.tryb_dzialek}`);
    if (diagnostics.teryt) extra.push(`TERYT: ${diagnostics.teryt}`);
    if (diagnostics.teryt_po_lokalnym != null) extra.push(`po TERYT: ${diagnostics.teryt_po_lokalnym}`);
    if (diagnostics.bbox_aktywny != null) extra.push(`BBOX: ${diagnostics.bbox_aktywny ? "tak" : "nie"}`);
    if (diagnostics.liczba_po_bbox_lokalnym != null) extra.push(`po ograniczeniu lokalnym: ${diagnostics.liczba_po_bbox_lokalnym}`);
    if (diagnostics.plik_pobrany) extra.push(`plik danych pobrany: ${diagnostics.plik_pobrany}`);
    if (diagnostics.dane_aktualne_do) extra.push(`najnowsza transakcja w pliku: ${diagnostics.dane_aktualne_do}`);
    const sampleLabel = (diagnostics.source_mode === "local_parquet" || diagnostics.source_mode === "r2_parquet") ? "Przykładowe adresy z Rejestru Cen Nieruchomości" : "Przykładowe adresy pobrane z WFS Geoportalu";
    const sampleText = samples.length ? `<br><b>${sampleLabel}:</b> ${escapeHtml(samples.slice(0, 12).join("; "))}` : "";
    const rawSamples = diagnostics.raw_field_samples || [];
    const priceSources = diagnostics.price_source_samples || [];
    const priceText = priceSources.length ? `<br><b>Źródła ceny:</b> ${escapeHtml(priceSources.join("; "))}` : "";
    const rawText = rawSamples.length ? `<br><b>Przykładowe surowe pola działek:</b> ${escapeHtml(rawSamples.slice(0, 2).map(x => JSON.stringify(x)).join(" | "))}` : "";
    $("auditSamples").innerHTML = `${extra.length ? `<b>Diagnostyka:</b> ${escapeHtml(extra.join(" · "))}` : ""}${sampleText}${priceText}${rawText}`;
    panel.style.display = "block";
  }

  function renderQualification(analysis) {
    $("rcn-qualification").hidden = !analysis.rows.length;
    const { active, withTentative } = analysis;
    $("rcn-rate-notice").textContent = [
      active.notice,
      withTentative.count !== active.count && withTentative.notice ? "Próba porównawcza · " + withTentative.notice : "",
    ].filter(Boolean).join(" ");
    const indicative = $("rcn-indicative-rates");
    const count = analysis.active.count - analysis.main.count;
    indicative.hidden = activeModuleFromInputs() !== "lokale" || count === 0;
    indicative.textContent = indicative.hidden ? ""
      : `Stawki w analizie bez potwierdzenia przypisania ceny do lokalu: ${count}. Cena z RCN może obejmować kilka lokali. Zakres statystyk zmienisz w sekcji „Kwalifikacja stawek”.`;
    $("rcn-rate-source").textContent = analysis.oldSource ? "Źródło nie podaje składu aktu w części danych." : "";
    const facts = $("rcn-rate-facts");
    const entries = qualificationFacts(analysis);
    facts.innerHTML = entries.map(([label, value]) => "<dt>" + escapeHtml(label) + "</dt><dd>"
      + escapeHtml(typeof value === "number" ? fmtNum(value) + (label.endsWith("transakcyjna") ? " zł/m²" : "") : value) + "</dd>").join("");
  }

  function renderStats(s) {
    if (s.price_m2_count < 3) {
      $("stats").innerHTML = "";
      $("summaryNote").textContent = "";
      return;
    }
    const est = s.estimated;
    const trend = s.trend;
    const md = s.market_distribution || {};
    const marketText = (md.pierwotny != null || md.wtorny != null)
      ? `<div class="market-card-lines"><div>rynek wtórny <b>${md.wtorny || 0}</b> (${fmtPct(md.wtorny_pct).replace("+", "")})</div><div>rynek pierwotny <b>${md.pierwotny || 0}</b> (${fmtPct(md.pierwotny_pct).replace("+", "")})</div>${md.other ? `<div>rynek nieokreślony <b>${md.other}</b> (${fmtPct((md.other / ((md.pierwotny||0)+(md.wtorny||0)+md.other))*100).replace("+", "")})</div>` : ""}</div>`
      : "—";
    const isDzialki = $("layer")?.value === "dzialki";
    const builtLand = isBuiltLandModule();
    const qualityCounts = s.price_m2_quality_counts || {};
    const qualitySummary = Object.entries(qualityCounts).map(([quality,count]) => `${quality}: ${count}`).join("; ");
    let items;
    if (builtLand) {
      items = [
        ["Liczba transakcji", s.count],
        ["Mediana ceny całej transakcji", fmtMoney(s.median_transaction_value)],
        ["Średnia cena całej transakcji", fmtMoney(s.avg_transaction_value)],
        ["Transakcje z policzoną ceną/m²", `${s.price_m2_count} / ${s.count}`],
        [`Mediana ${currentUnitPriceLabel().replace(/^Średnia /, "")}`, fmtMoney(s.median_price_m2)],
        [currentUnitPriceLabel(), fmtMoney(s.avg_price_m2)],
        ["Min pomocnicza cena/m² pow. porównawczej", fmtMoney(s.min_price_m2)],
        ["Max pomocnicza cena/m² pow. porównawczej", fmtMoney(s.max_price_m2)],
        ["Wskaźnik na pow. użytkowej RCN", `${s.usable_basis_count} / ${s.price_m2_count}`],
        ["Wskaźnik na szac. pow. kondygnacji (nie użytkowej)", `${s.estimated_basis_count} / ${s.price_m2_count}`],
        ["Średnia pow. gruntu (suma działek)", fmtArea(s.avg_area)],
        ["Transakcje z kompletną pow. użytkową RCN", `${s.building_area_count} / ${s.count}`],
        ["Średnia pow. użytk. budynków (RCN)", fmtArea(s.avg_building_area)],
        ["Transakcje z pełną pow. zabudowy", `${s.building_footprint_count} / ${s.count}`],
        ["Średnia pow. zabudowy budynków", fmtArea(s.avg_building_footprint_area)],
        ["Transakcje z kompletnym szacunkiem pow. kondygnacji", `${s.building_estimated_area_count} / ${s.count}`],
        ["Średnia szac. pow. kondygnacji (nie użytkowej)", fmtArea(s.avg_building_estimated_area)],
        ["Średnia liczba budynków na transakcję", s.avg_building_count != null ? fmtNum(s.avg_building_count, 1) : "—"],
      ];
    } else {
      items = [
        [isDzialki ? "Liczba pozycji (działki)" : "Liczba transakcji", s.count],
        ["Min powierzchnia", fmtArea(s.min_area)],
        ["Max powierzchnia", fmtArea(s.max_area)],
        ["Średnia powierzchnia", fmtArea(s.avg_area)],
        isDzialki
          ? [`<span class="stat-help" title="Mediana jest mniej wrażliwa na skrajne ceny niż średnia — przydatna, gdy w zbiorze mieszają się np. małe działki budowlane i duże grunty rolne.">Mediana cena/m² gruntu</span>`, fmtMoney(s.median_price_m2)]
          : ["Rodzaj rynku", marketText],
        ["Min cena/m²", fmtMoney(s.min_price_m2)],
        ["Max cena/m²", fmtMoney(s.max_price_m2)],
        [currentUnitPriceLabel(), fmtMoney(s.avg_price_m2)],
        [`<span class="stat-help" title="Zakres to średnia cena/m² pomnożona przez powierzchnię analizowanej nieruchomości, ±20%. Dolna granica: średnia × 0,8 × powierzchnia. Górna granica: średnia × 1,2 × powierzchnia. To orientacyjny przedział, nie precyzyjna wycena.">Przedział wartości</span>`, est ? `${fmtMoney(est.low)} – ${fmtMoney(est.high)}` : "—"],
        ["Wartość wg średniej ceny m²", est ? fmtMoney(est.by_avg) : "—"],
        ["Wartość analizowanej nieruchomości", s.subject_value ? fmtMoney(s.subject_value) : "—"],
        ["Odchylenie od wartości wg średniej", s.subject_diff_to_avg_transaction != null ? `${fmtMoney(s.subject_diff_to_avg_transaction)} (${fmtPct(s.subject_diff_to_avg_transaction_pct)})` : "—"],
      ];
    }
    $("stats").innerHTML = items.map(([label, value]) => `<div class="card"><div class="label">${label}</div><div class="value">${value}</div></div>`).join("");
    const details = [];
    if (est && $("layer")?.value !== "dzialki") details.push(`Szacowany zakres wartości wg średniej ceny/m²: ${fmtMoney(est.low)} – ${fmtMoney(est.high)}. Wartość wg średniej: ${fmtMoney(est.by_avg)}.`);
    if (trend && $("layer")?.value !== "dzialki") details.push(`Dynamika liczona jako porównanie średniej ceny/m²: ${trend.first_from}–${trend.first_to} (n=${trend.first_count}) i ${trend.second_from}–${trend.second_to} (n=${trend.second_count}).`);
    if (isDzialki) {
      if (builtLand) {
        details.push("Stawka potwierdzona dzieli cenę gruntu z budynkami przez pełną powierzchnię użytkową budynków objętych transakcją.");
        details.push(`Stawka dostępna dla ${s.price_m2_count} z ${s.count} transakcji. Średnia i mediana ceny całej transakcji korzystają z kwot podanych na poziomie transakcji.${qualitySummary ? ` Statusy stawek: ${qualitySummary}.` : ""}`);
      } else {
        details.push(`Stawka dostępna dla ${s.price_m2_count} z ${s.count} pozycji. Stawki obejmują potwierdzoną cenę składnika lub cenę aktu z pełną sumą powierzchni. Pozostałe ceny źródłowe są dostępne w tabeli z wyjaśnieniem.`);
      }
    }
    if (s.subject_diff_to_avg_transaction != null && $("layer")?.value !== "dzialki") details.push(`Wartość wpisana dla analizowanej nieruchomości różni się od wartości wg średniej ceny m² o ${fmtMoney(s.subject_diff_to_avg_transaction)} (${fmtPct(s.subject_diff_to_avg_transaction_pct)}).`);
    $("summaryNote").textContent = details.join(" ");
  }



  const lokalTableColumns = [
    { key: "_exclude", type: "none", label: "Pomiń" },
    { key: "date", type: "text", label: "Data" },
    { key: "address", type: "text", label: "Adres" },
    { key: "unit_number", type: "text", label: "Nr lokalu" },
    { key: "area", type: "number", label: "Pow. m²" },
    { key: "price", type: "number", label: "Cena" },
    { key: "price_m2", type: "number", label: "Cena/m²" },
    { key: "rate_class", type: "text", label: "Klasa stawki" },
    { key: "price_m2_quality", type: "text", label: "Uwagi" },
    { key: "market", type: "text", label: "Rynek" },
    { key: "right", type: "text", label: "Prawo" },
    { key: "property_type", type: "text", label: "Rodzaj" },
    { key: "function", type: "text", label: "Funkcja" },
    { key: "rooms", type: "number", label: "Liczba izb" },
    { key: "floor", type: "number", label: "Kondygnacja" },
    { key: "similarity_score", type: "number", label: "Podobieństwo" },
  ];

  const dzialkiTableColumns = [
    { key: "_exclude", type: "none", label: "Pomiń" },
    { key: "date", type: "text", label: "Data" },
    { key: "price", type: "number", label: "Cena z RCN (PLN)" },
    { key: "area", type: "number", label: "Pow. gruntu m²" },
    { key: "price_m2", type: "number", label: "Cena/m² gruntu" },
    { key: "rate_class", type: "text", label: "Klasa stawki" },
    { key: "analysis_included", type: "text", label: "W statystykach ceny/m²" },
    { key: "analysis_note", type: "text", label: "Powód / opis" },
    { key: "price_m2_quality", type: "text", label: "Uwagi do ceny/m²" },
    { key: "address", type: "text", label: "Adres / ID działki" },
    { key: "city", type: "text", label: "Miejscowość" },
    { key: "local_id", type: "text", label: "ID działki" },
    { key: "land_record_type_label", type: "text", label: "Typ rekordu" },
    { key: "transaction_type", type: "text", label: "Rodzaj transakcji" },
    { key: "market", type: "text", label: "Rynek" },
    { key: "property_type", type: "text", label: "Rodzaj nieruchomości" },
    { key: "right", type: "text", label: "Prawo" },
    { key: "function", type: "text", label: "Sposób użytkowania" },
    { key: "price_source", type: "text", label: "Źródło ceny" },
    { key: "area_source", type: "text", label: "Źródło powierzchni" },
  ];

  // Grunt zabudowany: transakcja gruntu połączona z transakcją budynku (po ID transakcji).
  // Cena jest łączna (grunt + budynki), więc zamiast ceny/m² gruntu pokazujemy dane budynków.
  const dzialkiBuiltTableColumns = [
    { key: "_exclude", type: "none", label: "Pomiń" },
    { key: "date", type: "text", label: "Data" },
    { key: "price", type: "number", label: "Cena z RCN (PLN)" },
    { key: "area", type: "number", label: "Pow. gruntu (suma działek) m²" },
    { key: "parcel_count", type: "number", label: "Liczba działek" },
    { key: "building_count", type: "number", label: "Liczba budynków" },
    { key: "building_types", type: "text", label: "Rodzaje budynków" },
    { key: "building_area", type: "number", label: "Pow. użytk. RCN m²" },
    { key: "building_footprint_area", type: "number", label: "Pow. zabudowy budynków m²" },
    { key: "building_floor_counts", type: "text", label: "Kondygnacje nadziemne (kolejno budynki)" },
    { key: "building_estimated_area", type: "number", label: "Szac. pow. kondygnacji m² (nie użytkowa)" },
    { key: "building_price_m2", type: "number", label: "Cena/m² pow. porównawczej (z gruntem)" },
    { key: "rate_class", type: "text", label: "Klasa stawki" },
    { key: "building_area_basis", type: "text", label: "Podstawa ceny/m²" },
    { key: "building_price_m2_quality", type: "text", label: "Uwagi do ceny/m²" },
    { key: "address", type: "text", label: "Adres / ID działki" },
    { key: "city", type: "text", label: "Miejscowość" },
    { key: "local_id", type: "text", label: "ID działki" },
    { key: "transaction_type", type: "text", label: "Rodzaj transakcji" },
    { key: "market", type: "text", label: "Rynek" },
    { key: "right", type: "text", label: "Prawo" },
    { key: "function", type: "text", label: "Sposób użytkowania" },
    { key: "price_source", type: "text", label: "Źródło ceny" },
  ];

  function currentTableColumns() {
    if ($("layer")?.value !== "dzialki") return lokalTableColumns;
    return ($("land_record_mode")?.value === "built_land") ? dzialkiBuiltTableColumns : dzialkiTableColumns;
  }

  function renderTableHeader() {
    const headRow = $("resultsTable")?.querySelector("thead tr");
    if (!headRow) return;
    headRow.innerHTML = currentTableColumns().map(c => `<th>${c.label}</th>`).join("");
  }

  function tableCellValue(r, key) {
    if (key === "_exclude") {
      const rowKey = escapeHtml(recordKey(r));
      const excluded = excludedTransactionKeys.has(recordKey(r));
      return `<input type="checkbox" class="exclude-row" data-key="${rowKey}" ${excluded ? "checked" : ""} title="Pomiń tę transakcję w bieżącej analizie" />`;
    }
    if (key === "area") {
      const title = r.is_built_land && r.parcel_area_complete === false
        ? ` title="Niepełna suma powierzchni działek: ${fmtNum(r.parcel_area_partial_sum)} m²"`
        : r.layer === "dzialki" && r.area == null && r.area_raw != null
          ? ` title="Wartość pola RCN: ${fmtNum(r.area_raw, 4)}. Jednostka wymaga potwierdzenia."`
          : "";
      return `<span${title}>${fmtNum(r.area)}</span>`;
    }
    if (key === "analysis_included") return unitPriceValue(r) != null && !excludedTransactionKeys.has(recordKey(r)) ? "TAK" : "NIE";
    if (key === "rate_class") {
      const explanation = rateReason(r);
      return escapeHtml(rateLabel(r)) + (explanation ? "<br>" + escapeHtml(explanation) : "");
    }
    if (key === "building_area") {
      if (r.building_area == null) return "—";
      return `${fmtNum(r.building_area)}${r.building_area_complete ? "" : ` (częściowo, ${escapeHtml(r.building_area_count || 0)}/${escapeHtml(r.building_count || "?")})`}`;
    }
    if (key === "building_footprint_area") {
      if (r.building_footprint_area == null) return "—";
      const complete = Number(r.building_footprint_count) === Number(r.building_count);
      return `${fmtNum(r.building_footprint_area)}${complete ? "" : ` (częściowo, ${escapeHtml(r.building_footprint_count || 0)}/${escapeHtml(r.building_count || "?")})`}`;
    }
    if (key === "building_floor_counts") return escapeHtml(r.building_floor_counts || "—");
    if (key === "building_estimated_area") {
      if (r.building_estimated_area == null) return "—";
      return `${fmtNum(r.building_estimated_area)}${r.building_estimated_area_complete ? "" : ` (częściowo, ${escapeHtml(r.building_estimated_area_count || 0)}/${escapeHtml(r.building_count || "?")})`}`;
    }
    if (key === "building_area_basis") return r.building_area_basis === "usable"
      ? "powierzchnia użytkowa RCN"
      : (r.building_area_basis === "estimated_footprint_floors" ? "szacunek: zabudowa × kondygnacje (nie użytkowa)" : "—");
    if (key === "building_price_m2" || key === "price_m2") return fmtMoney(unitPriceValue(r));
    if (key === "building_count" || key === "parcel_count") return escapeHtml(r[key] ?? "—");
    if (key === "building_types") return escapeHtml(r.building_types || "—");
    if (key === "price") return fmtMoney(r[key]);
    if (key === "similarity_score") return r[key] != null ? fmtNum(r[key], 1) + "%" : "—";
    if (key === "address" && isValidPolandPoint(r.lat, r.lon)) {
      const address = escapeHtml(r.address || r.local_id || "Pokaż na mapie");
      return `<button type="button" class="rcn-show-on-map" data-rcn-show-on-map aria-label="Pokaż na mapie: ${address}">${address}</button>`;
    }
    return escapeHtml(codeLabel(r[key]));
  }


  function sortRecords(records) {
    const col = currentTableColumns().find((item) => item.key === sortState.key);
    if (!col) return records;
    return [...records].sort((a, b) => {
      const sortable = (row) => {
        if (col.key === "price_m2" || col.key === "building_price_m2") return unitPriceValue(row);
        return col.type === "number" ? asFiniteNumber(row[col.key]) : row[col.key] || null;
      };
      const av = sortable(a), bv = sortable(b);
      if (av == null || bv == null) return Number(av == null) - Number(bv == null);
      const delta = col.type === "number" ? av - bv
        : String(av).localeCompare(String(bv), "pl", { sensitivity: "base", numeric: true });
      return delta * sortState.dir;
    });
  }

  function setupTableSorting(records) {
    const columns = currentTableColumns();
    $("resultsTable").querySelectorAll("thead th").forEach((th, index) => {
      const column = columns[index];
      if (!column || column.type === "none") return;
      const button = root.ownerDocument.createElement("button");
      const selected = sortState.key === column.key;
      button.type = "button";
      button.className = "sort-button";
      button.textContent = column.label + (selected ? (sortState.dir === 1 ? " ▲" : " ▼") : "");
      th.setAttribute("aria-sort", selected ? (sortState.dir === 1 ? "ascending" : "descending") : "none");
      button.addEventListener("click", () => {
        sortState = { key: column.key, dir: selected ? -sortState.dir : 1 };
        renderRows(records);
        $("resultsTable").querySelectorAll("thead th")[index]?.firstElementChild?.focus();
      });
      th.replaceChildren(button);
    });
  }

  function renderRows(records) {
    refreshOffersReport();
    const table = $("resultsTable");
    const body = table.querySelector("tbody");
    renderTableHeader();
    const displayRecords = sortRecords(records);
    setupTableSorting(records);
    const cols = currentTableColumns();

    body.innerHTML = displayRecords.map((r, idx) => {
      const key = recordKey(r);
      const excluded = excludedTransactionKeys.has(key);
      return `
      <tr class="result-row ${excluded ? "excluded" : ""} ${selectedKeys.has(key) ? "selected" : ""}" data-idx="${idx}" data-key="${escapeHtml(key)}" title="Kliknij, aby wyśrodkować mapę na tej transakcji">
        ${cols.map(c => `<td>${tableCellValue(r, c.key)}</td>`).join("")}
      </tr>`;
    }).join("");

    body.querySelectorAll("input.exclude-row").forEach(input => {
      input.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const key = input.dataset.key;
        if (input.checked) excludedTransactionKeys.add(key);
        else excludedTransactionKeys.delete(key);
        refreshFromBaseRecords({ keepView: true });
      });
    });
    body.querySelectorAll("tr.result-row").forEach(row => {
      row.querySelector("[data-rcn-show-on-map]")?.addEventListener("click", event => {
        event.stopPropagation();
        if (!map) return;
        map.getContainer().scrollIntoView({ block: "center" });
        focusRecordOnMap(displayRecords[Number(row.dataset.idx)]);
      });
      row.addEventListener("click", () => {
        const r = displayRecords[Number(row.dataset.idx)];
        if (r) selectRows([r]);
        if (r && isValidPolandPoint(r.lat, r.lon) && map) {
          map.setView([r.lat, r.lon], 16);
          if (analysisMarkerLayer) {
            analysisMarkerLayer.clearLayers();
            const unitPopup = r.is_built_land
              ? buildingUnitPriceDescription(r)
              : `${fmtMoney(r.price_m2)}/m²`;
            L.marker([r.lat, r.lon]).addTo(analysisMarkerLayer).bindPopup(`${escapeHtml(r.address || "")}<br>${unitPopup}`, mapPopupOptions(map)).openPopup();
          }
        }
      });
    });
  }


  // Najważniejsze dane jednej transakcji: wspólne dla okienka i podpowiedzi przy kursorze.
  function recordDetails(r, compact = false) {
    const built = r.is_built_land, land = r.layer === "dzialki", value = unitPriceValue(r);
    if (compact) return "<b>" + fmtMoney(r.price) + (value == null ? "" : " · " + fmtMoney(value) + "/m²") + "</b><br>"
      + escapeHtml([r.date, r.unit_number && "lok. " + r.unit_number, asFiniteNumber(r.area) != null && fmtNum(r.area) + " m²",
        r.floor && "kond. " + r.floor, codeLabel(r.market)].filter(Boolean).join(" · "));
    return [
      ["Data", r.date],
      ["Nr lokalu", r.unit_number],
      ["Kondygnacja", r.floor],
      [land ? "Pow. gruntu" : "Pow. użytkowa", asFiniteNumber(r.area) == null ? "" : fmtNum(r.area) + " m²"],
      ["Cena", fmtMoney(r.price)],
      ["Cena/m²", value == null ? "" : fmtMoney(value)],
      ["Rynek", codeLabel(r.market)],
      ["Budynki", built ? [r.building_count, r.building_types].filter(Boolean).join(" · ") : ""],
    ].filter(([, text]) => text != null && text !== "").map(([label, text]) => escapeHtml(label) + ": <b>" + escapeHtml(text) + "</b>")
      .concat(built ? builtLandAreaDetails(r) || [] : []).join("<br>");
  }

  function focusRecordOnMap(r) {
    if (r) openPointPopup([r]);
  }

  function openPointPopup(records) {
    const [first] = records;
    if (!map || !isValidPolandPoint(first.lat, first.lon)) return;
    const document = root.ownerDocument;
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = recordPlace(first) + (records.length > 1 ? " · transakcje: " + records.length : "");
    content.append(title);
    for (const r of records) {
      const entry = document.createElement(records.length > 1 ? "button" : "div");
      entry.className = "rcn-popup-record";
      entry.innerHTML = recordDetails(r, records.length > 1);
      if (records.length > 1) {
        entry.type = "button";
        entry.addEventListener("click", () => {
          selectRows([r]);
          for (const other of content.querySelectorAll(".rcn-popup-record")) other.classList.toggle("selected", other === entry);
        });
      }
      content.append(entry);
    }
    map.setView([first.lat, first.lon], Math.max(map.getZoom(), 17), { animate: true });
    L.popup(mapPopupOptions(map)).setLatLng([first.lat, first.lon]).setContent(content).openOn(map);
  }

  function renderStreets(streets) {
    const body = $("streetsTable").querySelector("tbody");
    body.innerHTML = streets.map(r => `
      <tr><td>${escapeHtml(r.street)}</td><td>${escapeHtml(r.count)}</td><td>${fmtMoney(r.avg_price_m2)}</td><td>${fmtMoney(r.median_price_m2)}</td><td>${fmtMoney(r.min_price_m2)}</td><td>${fmtMoney(r.max_price_m2)}</td></tr>`).join("");
  }

  function priceColor(value, min, max) {
    if (!Number.isFinite(value)) return "#677681";
    if (min == null || max == null || max === min) return "#2563eb";
    const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
    // gradient blue -> cyan -> yellow -> red
    const stops = [
      [0.00, [37, 99, 235]],
      [0.35, [6, 182, 212]],
      [0.65, [250, 204, 21]],
      [1.00, [220, 38, 38]],
    ];
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (t >= stops[i][0] && t <= stops[i+1][0]) { a = stops[i]; b = stops[i+1]; break; }
    }
    const u = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
    const rgb = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * u));
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  }

  function renderLegend(min, max, hasUnpriced) {
    const el = $("mapLegend");
    const buckets = min == null || max == null ? 0 : (max === min ? 1 : 5);
    const legendTitle = isBuiltLandModule() ? "Pomocnicza cena/m² (z gruntem)" : currentUnitPriceLabel().replace(/^Średnia /, "");
    let html = buckets ? `<div class="legend-title">${legendTitle}</div>` : "";
    for (let i = 0; i < buckets; i++) {
      const lo = min + (max - min) * i / buckets;
      const hi = min + (max - min) * (i + 1) / buckets;
      const color = priceColor((lo + hi) / 2, min, max);
      const label = lo === hi ? fmtMoney(lo) : `${fmtNum(lo, 0)}–${fmtNum(hi, 0)} zł`;
      html += `<div class="legend-row"><span class="legend-swatch" style="background:${color}"></span><span>${label}</span></div>`;
    }
    if (hasUnpriced) html += '<div class="legend-row"><span class="legend-swatch" style="background:#677681"></span>Brak stawki</div>';
    el.innerHTML = html;
  }

  // Podświetlenie zostaje do wskazania kolejnej transakcji.
  function selectRows(records) {
    selectedKeys = new Set(records.map(recordKey));
    let first;
    for (const row of root.querySelectorAll("tr.result-row")) {
      const selected = selectedKeys.has(row.dataset.key);
      row.classList.toggle("selected", selected);
      if (selected) first ??= row;
    }
    if (first) scrollToTransactionRow(first);
  }

  const MAP_FIT_PADDING_PX = 28;

  function fitMapToHits(bounds) {
    if (!map || !bounds || !bounds.isValid()) return;
    try { map.invalidateSize({ animate: false, pan: false }); } catch (e) {}
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    if (sw.equals(ne)) { map.setView(sw, 17, { animate: false }); return; }
    map.fitBounds(bounds, { padding: [MAP_FIT_PADDING_PX, MAP_FIT_PADDING_PX], maxZoom: 18, animate: false });
  }

  function renderMap(records, centerForCircle = null, showResultsWithoutRates = false, keepView = false) {
    if (!markersLayer || !radiusLayer) return;
    try { if (map) map.invalidateSize(true); } catch (e) {}
    markersLayer.clearLayers();
    radiusLayer.clearLayers();
    if (analysisMarkerLayer) analysisMarkerLayer.clearLayers();
    const pts = records.filter(r => isValidPolandPoint(r.lat, r.lon)).map(r => ({...r, lat: Number(r.lat), lon: Number(r.lon), price_m2: unitPriceValue(r), price: asFiniteNumber(r.price), area: asFiniteNumber(r.area)}));
    // Limit dotyczy punktów, więc w pokazanym miejscu nie brakuje żadnej transakcji.
    const groups = groupByPoint(pts), shownGroups = groups.slice(0, 1500), visible = shownGroups.flat();
    const prices = showResultsWithoutRates ? [] : visible.map(r => r.price_m2).filter(v => Number.isFinite(v));
    const { min, max } = rateExtrema(prices);
    $("rcn-map-count").textContent = records.length
      ? `${showResultsWithoutRates ? "Transakcje bez stawek w analizie" : "W analizie"} ${records.length} · na mapie ${visible.length} w ${shownGroups.length} punktach${groups.length > shownGroups.length ? ` (z ${groups.length}; limit 1500)` : ""}`
      : "";
    renderLegend(min, max, visible.length !== prices.length);

    // Własny tooltip przy kursorze — nie używa Leaflet popup, więc nie jest obcinany przez mapę
    let tooltip = root.getElementById("rcn-map-tooltip");
    if (!tooltip) {
      tooltip = root.ownerDocument.createElement("div");
      tooltip.id = "rcn-map-tooltip";
      tooltip.className = "rcn-tooltip";
      tooltip.style.display = "none";
      root.appendChild(tooltip);
    }

    function showTooltip(e, html) {
      tooltip.innerHTML = html;
      tooltip.style.display = "block";
      moveTooltip(e);
    }
    function moveTooltip(e) {
      const x = e.originalEvent ? e.originalEvent.clientX : e.clientX;
      const y = e.originalEvent ? e.originalEvent.clientY : e.clientY;
      const tw = tooltip.offsetWidth, th = tooltip.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      let left = x + 14, top = y - 10;
      if (left + tw > vw - 8) left = x - tw - 14;
      if (top + th > vh - 8) top = vh - th - 8;
      tooltip.style.left = left + "px";
      tooltip.style.top = top + "px";
    }
    function hideTooltip() { tooltip.style.display = "none"; }

    hideTooltip();
    const bindPoint = (layer, group, html) => {
      layer.on("mouseover", (e) => { markerClickInProgress = true; showTooltip(e, html); });
      layer.on("mousemove", moveTooltip);
      layer.on("mouseout", () => { markerClickInProgress = false; hideTooltip(); });
      layer.on("click", (e) => { markerClickInProgress = false; L.DomEvent.stopPropagation(e); hideTooltip(); selectRows(group); openPointPopup(group); });
      layer.on("contextmenu", (e) => { L.DomEvent.stopPropagation(e); hideTooltip(); selectRows(group); pointMenu.open(group, e.originalEvent ?? e, map.getContainer()); });
    };
    shownGroups.forEach(group => {
      const [r] = group, many = group.length > 1;
      const rates = group.map(item => item.price_m2).filter(Number.isFinite), range = rateExtrema(rates);
      const html = "<b>" + escapeHtml(recordPlace(r) || "—") + "</b><br>" + (many
        ? "Transakcje: <b>" + group.length + "</b>" + (rates.length ? "<br>Cena/m²: <b>" + fmtMoney(range.min) + (range.max > range.min ? " – " + fmtMoney(range.max) : "") + "</b>" : "")
        : recordDetails(r));
      const color = many ? "#334155" : priceColor(r.price_m2, min, max);
      const shapes = group.filter(item => item.geometry?.type === "Polygon" && item.geometry.coordinates?.length);
      for (const item of many ? shapes.slice(0, 1) : shapes) {
        const latlngs = item.geometry.coordinates.map(ring => ring.map(pt => [pt[1], pt[0]]));
        bindPoint(L.polygon(latlngs, { color, fillColor: color, fillOpacity: many ? 0.12 : 0.28, weight: 2 }).addTo(markersLayer), group, html);
      }
      if (many) {
        const icon = L.divIcon({ className: "rcn-multi-point", iconSize: [26, 26], iconAnchor: [13, 13],
          html: '<span style="background:' + pointColors(group.map(item => item.price_m2), value => priceColor(value, min, max)) + '"><b>' + group.length + "</b></span>" });
        bindPoint(L.marker([r.lat, r.lon], { icon, alt: recordPlace(r) + ", transakcje: " + group.length }).addTo(markersLayer), group, html);
      } else if (!shapes.length) {
        bindPoint(L.circleMarker([r.lat, r.lon], { radius: 6, color, fillColor: color, fillOpacity: 0.78, weight: 1.5 }).addTo(markersLayer), group, html);
      }
    });

    drawSpatialOverlay();
    if (markersLayer && markersLayer.bringToFront) markersLayer.bringToFront();
    if (pts.length) {
      // Bounds liczymy z tych samych punktów, które faktycznie rysujemy —
      // inaczej niewidoczne na mapie rekordy rozciągałyby widok na puste obszary.
      const bounds = L.latLngBounds(visible.map(r => [r.lat, r.lon]));
      const centerObj = centerForCircle || getCenter(pts);
      const center = centerObj ? L.latLng(centerObj.lat, centerObj.lon) : bounds.getCenter();
      if (getAreaMode() === "radius" && $("use_radius").checked && !analysisCenter) {
        const radius = Number($("radius_m").value || 800);
        L.circle(center, {
          radius,
          color: "#f39c12",
          weight: 2.5,
          dashArray: "8 8",
          fillColor: "#f39c12",
          fillOpacity: 0.10,
          interactive: false
        }).addTo(radiusLayer);
      }
      try {
        // Zawsze dopasowanie do TRAFIEŃ (także przy promieniu / obszarze): mapa nie pokazuje
        // pustych fragmentów, w których nie ma żadnej transakcji. Pominięcie transakcji nie rusza widoku.
        if (!keepView) fitMapToHits(bounds);
      } catch (e) {
        console.warn("Nie udało się dopasować mapy:", e);
      }
    } else if (centerForCircle && isValidPolandPoint(centerForCircle.lat, centerForCircle.lon) && map) {
      // Gdy wyszukiwanie nie zwróci punktów, mapa nadal ma pokazać wybraną miejscowość,
      // a nie zostać w poprzednim miejscu.
      map.setView([Number(centerForCircle.lat), Number(centerForCircle.lon)], Math.max(map.getZoom(), 13));
    }
    scheduleVisualRefresh();
  }

  function fillMissingMonths(series) {
    if (!series.length) return series;
    const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5)) - 1;
    const known = new Map(series.map((period) => [monthIndex(period.month), period]));
    const first = monthIndex(series[0].month);
    const last = monthIndex(series.at(-1).month);
    return Array.from({ length: last - first + 1 }, (_, index) => {
      const month = first + index;
      const label = Math.floor(month / 12) + "-" + String((month % 12) + 1).padStart(2, "0");
      return known.get(month) ?? { month: label, count: 0, avg_price_m2: null, median_price_m2: null };
    });
  }

  function renderCharts(records, stats) {
    const monthly = fillMissingMonths(stats.monthly_series ?? []);
    const labels = monthly.map(r => r.month);
    const avgValues = monthly.map(r => asFiniteNumber(r.avg_price_m2));
    const medValues = monthly.map(r => asFiniteNumber(r.median_price_m2));
    if (priceChart) priceChart.destroy();

    const priceCanvas = $("priceChart");
    const emptyTrend = !labels.length || (!avgValues.some(v => v != null) && !medValues.some(v => v != null));
    priceChart = new Chart(priceCanvas, {
      type: "line",
      data: {
        labels: labels.length ? labels : ["brak danych"],
        datasets: [
          { label: "Średnia", data: avgValues.length ? avgValues : [null], tension: 0.25, pointRadius: 3 },
          { label: "Mediana", data: medValues.length ? medValues : [null], tension: 0.25, pointRadius: 3 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: { callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${fmtMoney(ctx.raw)}`,
            footer: (items) => {
              const month = monthly[items[0]?.dataIndex];
              return ["Liczba pozycji w miesiącu: " + (month?.count ?? 0), month?.notice].filter(Boolean);
            },
          } },
          title: { display: emptyTrend, text: "Brak danych do wykresu dynamiki" }
        },
        scales: {
          x: { title: { display: true, text: "Data transakcji (miesiąc)" }, ticks: { maxTicksLimit: 10 } },
          y: { title: { display: true, text: "zł/m²" }, ticks: { callback: (v) => fmtNum(v, 0) }, beginAtZero: false }
        }
      }
    });

    const nums = records.map(unitPriceValue).filter(v => v != null).map(Math.round);
    const buckets = [];
    if (nums.length) {
      const { min, max } = rateExtrema(nums);
      const step = Math.max(1, Math.ceil((max - min) / 10));
      for (let i = 0; i < 10; i++) buckets.push({ label: `${fmtNum(min + i * step, 0)}–${fmtNum(min + (i + 1) * step, 0)}`, count: 0 });
      nums.forEach(v => { const idx = Math.min(9, Math.floor((v - min) / step)); buckets[idx].count++; });
    }
    if (histChart) histChart.destroy();
    histChart = new Chart($("histChart"), {
      type: "bar",
      data: { labels: buckets.map(b => b.label), datasets: [{ label: "Liczba transakcji", data: buckets.map(b => b.count) }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { title: { display: true, text: "Przedział ceny (zł/m²)" }, ticks: { maxRotation: 45, minRotation: 45 } },
          y: { title: { display: true, text: "Liczba transakcji" }, beginAtZero: true }
        }
      }
    });
    scheduleVisualRefresh();
  }

  function refreshCalculatedOnly() {
    if (baseRecords.length) refreshFromBaseRecords();
  }


  let citySuggestTimer = null;

  function hideCitySuggestions() {
    const box = $("city_suggestions");
    if (box) box.classList.add("hidden");
  }

  function clearMapAnalysisContext() {
    analysisCenter = null;
    polygonPoints = [];
    polygonClosed = false;
    if (analysisMarkerLayer) analysisMarkerLayer.clearLayers();
    if (radiusLayer) radiusLayer.clearLayers();
    if (polygonLayer) polygonLayer.clearLayers();
    if ($("use_radius")) $("use_radius").checked = false;
    if ($("area_mode")) $("area_mode").value = "none";
    if ($("radius_m")) $("radius_m").disabled = true;
    updateAreaModeUI();
  }

  function enableSimpleDzialkiRadius(place) {
    if (!place || !isValidPolandPoint(place.lat, place.lon)) return false;
    if ($("layer")?.value !== "dzialki") return false;
    analysisCenter = { lat: Number(place.lat), lon: Number(place.lon) };
    if ($("radius_m")) {
      const current = Number($("radius_m").value || 0);
      if (!Number.isFinite(current) || current < 3000) $("radius_m").value = "5000";
    }
    setAreaMode("radius");
    if ($("use_radius")) $("use_radius").checked = true;
    updateRadiusLabel();
    drawAnalysisOverlay(analysisCenter);
    if (map) map.setView([analysisCenter.lat, analysisCenter.lon], Math.max(map.getZoom() || 0, 13));
    return true;
  }

  async function ensureLokalePlaceCenter() {
    if ($("layer")?.value === "dzialki") return;
    const mode = getAreaMode();
    if ((mode === "radius" && analysisCenter) || (mode === "polygon" && polygonClosed && polygonPoints.length >= 3)) {
      // Przy aktywnym obszarze nie przestawiamy mapy z powrotem na miejscowość.
      return;
    }
    const city = $("city")?.value.trim() || "";
    if (!city) return;
    if (selectedPlace && isValidPolandPoint(selectedPlace.lat, selectedPlace.lon)) {
      if (map) {
        map.setView([Number(selectedPlace.lat), Number(selectedPlace.lon)], Math.max(map.getZoom() || 0, 12));
        scheduleVisualRefresh();
      }
      return;
    }
    try {
      const url = `/api/geocode?city=${encodeURIComponent(city)}${$("teryt")?.value ? `&teryt=${encodeURIComponent($("teryt").value)}` : ""}`;
      const res = await fetch(url);
      const place = await res.json();
      if (place && isValidPolandPoint(place.lat, place.lon)) {
        selectedPlace = {
          city: place.city || city,
          gmina: place.gmina || $("gmina")?.value || "",
          powiat: place.powiat || $("powiat")?.value || "",
          voivodeship: place.voivodeship || $("voivodeship")?.value || "",
          teryt: place.teryt || $("teryt")?.value || "",
          lat: Number(place.lat),
          lon: Number(place.lon),
          source: place.source || "geocode"
        };
        if (selectedPlace.teryt && $("teryt")) $("teryt").value = selectedPlace.teryt;
        if (map) {
          map.setView([selectedPlace.lat, selectedPlace.lon], Math.max(map.getZoom() || 0, 12));
          scheduleVisualRefresh();
        }
      }
    } catch (e) {
      // Brak centrowania nie blokuje wyszukiwania — backend też spróbuje ustalić BBOX miejscowości.
    }
  }

  async function ensureDzialkiPlaceCenter() {
    if ($("layer")?.value !== "dzialki") return;
    if (analysisCenter && isValidPolandPoint(analysisCenter.lat, analysisCenter.lon)) return;
    if (selectedPlace && enableSimpleDzialkiRadius(selectedPlace)) return;
    const city = $("city")?.value.trim() || "";
    if (!city) return;
    try {
      const url = `/api/geocode?city=${encodeURIComponent(city)}${$("teryt")?.value ? `&teryt=${encodeURIComponent($("teryt").value)}` : ""}`;
      const res = await fetch(url);
      const place = await res.json();
      if (place && isValidPolandPoint(place.lat, place.lon)) {
        selectedPlace = {
          city: place.city || city,
          gmina: place.gmina || $("gmina")?.value || "",
          powiat: place.powiat || $("powiat")?.value || "",
          voivodeship: place.voivodeship || $("voivodeship")?.value || "",
          teryt: place.teryt || $("teryt")?.value || "",
          lat: Number(place.lat),
          lon: Number(place.lon),
          source: place.source || "geocode"
        };
        if (selectedPlace.teryt && $("teryt")) $("teryt").value = selectedPlace.teryt;
        enableSimpleDzialkiRadius(selectedPlace);
      }
    } catch (e) {
      // brak geokodowania nie blokuje wyszukiwania, ale wtedy backend nie ma punktu promienia
    }
  }


  async function resolvePlaceCoordinates(place) {
    const out = { ...(place || {}) };
    const isLokale = $("layer")?.value === "lokale";
    // Dla lokali zawsze odpytujemy backend o najlepszy punkt miejscowości.
    // Część podpowiedzi TERYT ma kod/nazwę, ale bez dobrego punktu dla mapy.
    // Backend potrafi wtedy wyznaczyć centrum z rzeczywistych punktów RCN.
    if (!isLokale && isValidPolandPoint(out.lat, out.lon) && out.bbox4326) return out;
    const q = new URLSearchParams();
    if (out.city) q.set("city", out.city);
    if (out.gmina) q.set("gmina", out.gmina);
    if (out.powiat) q.set("powiat", out.powiat);
    if (out.voivodeship) q.set("voivodeship", out.voivodeship);
    if (out.teryt) q.set("teryt", out.teryt);
    if (!q.get("city")) return out;
    try {
      const res = await fetch(`/api/geocode?${q.toString()}`);
      const data = await res.json();
      if (data && !data.detail) {
        for (const k of ["city", "gmina", "powiat", "voivodeship", "teryt", "lat", "lon", "bbox4326", "source", "records_for_center"]) {
          if (data[k] !== undefined && data[k] !== null && data[k] !== "") out[k] = data[k];
        }
      }
    } catch (e) {
      // Brak koordynat nie blokuje wyszukiwania. Backend i tak spróbuje użyć TERYT/ID lokalu.
    }
    return out;
  }

  async function fetchCitySuggestions(q) {
    const box = $("city_suggestions");
    if (!box) return;
    if (!q || q.trim().length < 3) {
      box.innerHTML = "";
      box.classList.add("hidden");
      return;
    }
    try {
      const res = await fetch(`/api/place_suggest?q=${encodeURIComponent(q.trim())}`);
      const items = await res.json();
      if (!Array.isArray(items) || !items.length) {
        box.innerHTML = `<div class="suggestion-item"><div class="suggestion-meta">Brak podpowiedzi</div></div>`;
        box.classList.remove("hidden");
        return;
      }
      box.innerHTML = items.map((it, idx) => {
        const meta = [it.voivodeship, it.powiat, it.gmina, it.teryt ? `TERYT ${it.teryt}` : ""].filter(Boolean).join(" • ");
        return `<div class="suggestion-item" data-idx="${idx}">
          <div class="suggestion-title">${escapeHtml(it.city)}</div>
          <div class="suggestion-meta">${escapeHtml(meta || it.display_name || "")}</div>
        </div>`;
      }).join("");
      box.classList.remove("hidden");
      box.querySelectorAll(".suggestion-item[data-idx]").forEach(el => {
        el.addEventListener("click", async () => {
          const raw = items[Number(el.dataset.idx)];
          cityChangedManually = false;
          $("city").value = raw.city || "";
          if ($("teryt")) $("teryt").value = raw.teryt || "";
          if ($("voivodeship") && raw.voivodeship) $("voivodeship").value = raw.voivodeship;
          if ($("powiat") && raw.powiat) $("powiat").value = raw.powiat;
          if ($("gmina") && raw.gmina) $("gmina").value = raw.gmina;
          if ($("street")) $("street").value = "";
          clearMapAnalysisContext();

          const it = await resolvePlaceCoordinates(raw);
          selectedPlace = it;
          if (it.teryt && $("teryt")) $("teryt").value = it.teryt || "";
          if (it.voivodeship && $("voivodeship")) $("voivodeship").value = it.voivodeship;
          if (it.powiat && $("powiat")) $("powiat").value = it.powiat;
          if (it.gmina && $("gmina")) $("gmina").value = it.gmina;

          enableSimpleDzialkiRadius(it);
          if (isValidPolandPoint(it.lat, it.lon) && map) {
            map.setView([Number(it.lat), Number(it.lon)], 13);
            scheduleVisualRefresh();
          }
          hideCitySuggestions();
          const radiusNote = ($("layer")?.value === "dzialki") ? " W module Działki ustawiono prosty tryb: punkt miejscowości + promień." : "";
          const centerNote = isValidPolandPoint(it.lat, it.lon) ? " Mapa została ustawiona na miejscowość." : "";
          $("status").textContent = `Wybrano miejscowość: ${it.city || raw.city}${it.voivodeship ? " — " + it.voivodeship : ""}.${centerNote}${radiusNote} Kliknij „Szukaj”, aby odświeżyć wynik.`;
        });
      });
    } catch (e) {
      box.innerHTML = "";
      box.classList.add("hidden");
    }
  }

  function setupCitySuggestions() {
    const city = $("city");
    if (!city) return;
    city.addEventListener("input", () => {
      cityChangedManually = true;
      selectedPlace = null;
      if ($("teryt")) $("teryt").value = "";
      cancelLater(citySuggestTimer);
      citySuggestTimer = later(() => fetchCitySuggestions(city.value), 350);
    });
    city.addEventListener("blur", () => later(() => {
      hideCitySuggestions();
      if (city.value.trim() && !$('teryt').value.trim()) {
        $("status").textContent = "Możesz wybrać miejscowość z listy podpowiedzi. Jeśli jej nie wybierzesz, aplikacja spróbuje ustalić miejscowość automatycznie przy wyszukiwaniu.";
      }
    }, 180));
  }

  async function fillAdministrativeFromCity() {
    const city = $("city").value.trim();
    if (!city) return;
    try {
      const res = await fetch(`/api/geocode?city=${encodeURIComponent(city)}${$("teryt")?.value ? `&teryt=${encodeURIComponent($("teryt").value)}` : ""}`);
      const data = await res.json();
      if (data.teryt && $("teryt")) $("teryt").value = data.teryt;
      if (data.voivodeship && !$("voivodeship").value) $("voivodeship").value = data.voivodeship.toLowerCase();
      if (data.powiat && !$("powiat").value) $("powiat").value = data.powiat.replace(/^powiat\s+/i, "");
      if (data.gmina && !$("gmina").value) $("gmina").value = data.gmina.replace(/^gmina\s+/i, "");
    } catch (e) { /* brak autouzupełniania nie blokuje wyszukiwania */ }
  }


  let currentSearch = null;
  let waitTimer = null;

  function setSearchWaiting(waiting) {
    const wait = $("rcn-wait");
    cancelLater(waitTimer);
    wait.hidden = !waiting;
    $("searchBtn").disabled = waiting;
    $("similarBtn").disabled = waiting;
    if (!waiting) return;
    const started = Date.now();
    const tick = () => {
      wait.textContent = "Oczekiwanie na dane RCN — " + Math.floor((Date.now() - started) / 1000) + " s";
      waitTimer = later(tick, 1000);
    };
    tick();
  }

  function stopSearch() {
    currentSearch?.abort();
    currentSearch = null;
    setSearchWaiting(false);
  }

  async function search() {
    if (currentSearch || signal.aborted) return;
    if (!$("city").value.trim() && !($("gmina_mode").checked && (shared ? location?.gmina : $("gmina_gmina").value))
        && !(getAreaMode() === "radius" && analysisCenter)
        && !(getAreaMode() === "polygon" && polygonClosed)) {
      $("status").textContent = shared ? "Wybierz lokalizację w Start lub wyznacz obszar analizy na mapie."
        : "Wybierz miejscowość, całą gminę lub gotowy obszar na mapie.";
      return;
    }
    const request = new AbortController();
    currentSearch = request;
    setSearchWaiting(true);
    try {
      // Jeżeli użytkownik ręcznie zmienił miejscowość, najpierw usuwamy poprzedni punkt/promień.
      // Dzięki temu nowe wyszukiwanie nie korzysta przypadkowo ze starego obszaru.
      if (cityChangedManually) {
        clearMapAnalysisContext();
        cityChangedManually = false;
      }
      if (!shared && $("layer")?.value === "dzialki") {
        await ensureDzialkiPlaceCenter();
      } else if (!shared) {
        await ensureLokalePlaceCenter();
      }
      if (signal.aborted || request !== currentSearch) return;
      // Przy nowym wyszukiwaniu czyścimy stare wyniki, aby eksport nie pokazał poprzedniej miejscowości.
      baseRecords = [];
      lastRecords = [];
      lastAnalysis = selectRcnRates([]);
      renderQualification(lastAnalysis);
      resultQuery = renderedQuery = "";
      $("rcn-scope-warning").hidden = true;
      excludedTransactionKeys.clear();
      renderRows([]);
      renderMap([]);
      renderStats({ count: 0, price_m2_count: 0, price_m2_quality_counts: {}, market_distribution: {} });
      renderAudit(null);
      $("summaryNote").textContent = "";
      const requestedParams = params();
      const activeCity = $("city").value.trim();
      const activeStreet = new URLSearchParams(requestedParams).get("street");
      const activeModule = $("layer").value === "dzialki" ? landModeLabel() : "lokale";
      const activeTeryt = $("teryt")?.value || "";
      $("status").textContent = `Odświeżam dane RCN — moduł: ${activeModule}${activeCity ? ", miasto: " + activeCity : ""}${activeStreet ? ", ulica/obręb: " + activeStreet : ""}${activeTeryt ? ", TERYT: " + activeTeryt : ""}...`;
      const requestedQuery = queryExcludingDate();
      const res = await fetch(`/api/search?${requestedParams}`, { signal: request.signal });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); }
      catch { throw new Error("Serwer zwrócił nieczytelną odpowiedź."); }
      if (signal.aborted || request !== currentSearch) return;
      if (!res.ok) throw new Error(formatApiError(data?.detail));
      if (!Array.isArray(data?.records)) throw new Error("W odpowiedzi zabrakło listy transakcji.");
      if (requestedQuery !== queryExcludingDate()) {
        $("status").textContent = "Filtry zmieniły się podczas pobierania. Kliknij „Szukaj”, aby pobrać właściwe dane.";
        return;
      }
      baseRecords = prepareRcnRecords(data.records, activeModuleFromInputs());
      resultQuery = requestedParams;
      excludedTransactionKeys.clear();
      lastDiagnostics = data.diagnostics || null;
      {
        const fetchedParams = new URLSearchParams(requestedParams);
        lastFetchDateFrom = fetchedParams.get("date_from") || "";
        lastFetchDateTo = fetchedParams.get("date_to") || "";
        lastFetchQuery = requestedQuery;
        pruneSearchResultsCache();
        searchResultsCache = searchResultsCache.filter(e => e.key !== lastFetchQuery);
        searchResultsCache.push({
          key: lastFetchQuery,
          dateFrom: lastFetchDateFrom,
          dateTo: lastFetchDateTo,
          records: baseRecords,
          query: requestedParams,
          diagnostics: lastDiagnostics,
          timestamp: Date.now(),
        });
        if (searchResultsCache.length > SEARCH_CACHE_MAX_ENTRIES) searchResultsCache.shift();
      }
      refreshFromBaseRecords();
      if (!baseRecords.length && activeStreet && !$("wholePlaceWrap").classList.contains("hidden")) {
        $("status").textContent += " Możesz wybrać „Cała miejscowość” i ponowić wyszukiwanie.";
      }
      if (demo) $("status").textContent += " Dane przykładowe.";
      else if (data.source) $("status").textContent += " Źródło: Rejestr Cen Nieruchomości.";
    } catch (e) {
      if (signal.aborted || request !== currentSearch) return;
      $("status").textContent = e.name === "TimeoutError"
        ? "Usługa RCN nie odpowiedziała w ciągu 120 s. Spróbuj ponownie."
        : `Błąd pobierania danych. ${e.message}`;
    } finally {
      if (request === currentSearch) {
        currentSearch = null;
        setSearchWaiting(false);
      }
    }
  }

  function clearFilters() {
    stopSearch();
    resultQuery = renderedQuery = "";
    $("rcn-scope-warning").hidden = true;
    const currentLayer = $("layer").value || "lokale";
    selectedPlace = null;
    analysisCenter = null;
    polygonPoints = [];
    polygonClosed = false;
    if (polygonLayer) polygonLayer.clearLayers();
    if (analysisMarkerLayer) analysisMarkerLayer.clearLayers();
    if ($("city")) $("city").value = "";
    if ($("teryt")) $("teryt").value = "";
    if ($("gmina_voivodeship")) $("gmina_voivodeship").value = "";
    resetGminaSelect("gmina_powiat", "— najpierw wybierz województwo —");
    resetGminaSelect("gmina_gmina", "— najpierw wybierz powiat —");
    resetGminaSelect("gmina_miejscowosc", "— najpierw wybierz gminę —");
    if ($("gmina_mode")) $("gmina_mode").checked = false;
    root.querySelectorAll("input").forEach(i => {
      if (i.type === "checkbox") i.checked = false;
      else if (i.type !== "range" && i.type !== "hidden") i.value = "";
    });
    similarMode = false;
    if ($("teryt")) $("teryt").value = "";
    $("right").value = "";
    $("market").value = "";
    if ($("subject_area_filter_mode")) $("subject_area_filter_mode").value = "all";
    if ($("subject_area_min")) $("subject_area_min").value = "";
    if ($("subject_area_max")) $("subject_area_max").value = "";
    $("area_tolerance").value = "20";
    updateSubjectAreaFilterMode();
    $("radius_m").value = "800";
    initDaySlider();
    updateRadiusLabel();
    $("summaryNote").textContent = "";
    $("mapLegend").innerHTML = "";
    setAreaMode("none");
    baseRecords = [];
    lastRecords = [];
    excludedTransactionKeys.clear();
    lastDiagnostics = null;
    renderAudit(null);
    renderMap([]);
    const module = currentLayer === "dzialki" ? activeModuleFromInputs() : "lokale";
    delete tentativeRatesByMode[module];
    if (module === "lokale") tentativeRatesByMode.lokale = true;
    setModule(module);
    if (currentLayer !== "dzialki") {
      if ($("exclude_outliers")) $("exclude_outliers").checked = true;
      if ($("function")) $("function").value = "mieszkalna";
    }
  }

  $("date_start_idx").addEventListener("input", () => { clearDatePreset(); updateDateRange(); scheduleDateRangeChange("Zmieniono zakres dat."); });
  $("date_end_idx").addEventListener("input", () => { clearDatePreset(); updateDateRange(); scheduleDateRangeChange("Zmieniono zakres dat."); });
  $("date_from").addEventListener("change", () => { updateDateRangeFromInputs(); scheduleDateRangeChange("Zmieniono datę od."); });
  $("date_to").addEventListener("change", () => { updateDateRangeFromInputs(); scheduleDateRangeChange("Zmieniono datę do."); });
  $("last12").addEventListener("change", () => { if ($("last12").checked) applyDatePreset(12); else clearDatePreset(); updateDateRange(); scheduleDateRangeChange("Zmieniono zakres dat."); });
  $("last24").addEventListener("change", () => { if ($("last24").checked) applyDatePreset(24); else clearDatePreset(); updateDateRange(); scheduleDateRangeChange("Zmieniono zakres dat."); });
  $("radius_m").addEventListener("input", () => {
    updateRadiusLabel();
    if (getAreaMode() === "radius") {
      drawSpatialOverlay();
      scheduleSpatialAutoSearch("Zmieniono promień na mapie — odświeżam wynik...");
    }
  });
  $("area_mode").addEventListener("change", () => {
    const mode = getAreaMode();
    if (mode !== "polygon") {
      polygonPoints = [];
      polygonClosed = false;
      if (polygonLayer) polygonLayer.clearLayers();
    }
    if (mode !== "radius" && radiusLayer) radiusLayer.clearLayers();
    setAreaMode(mode);
    const hasRadiusCenter = analysisCenter || selectedPlace;
    if (baseRecords.length || mode === "radius" || mode === "polygon") {
      if (mode === "none" || (mode === "radius" && hasRadiusCenter) || (mode === "polygon" && polygonClosed && polygonPoints.length >= 3)) {
        if (mode === "radius" && !analysisCenter && selectedPlace && isValidPolandPoint(selectedPlace.lat, selectedPlace.lon)) {
          analysisCenter = { lat: Number(selectedPlace.lat), lon: Number(selectedPlace.lon) };
          drawAnalysisOverlay(analysisCenter);
        }
        scheduleSpatialAutoSearch("Zmieniono tryb obszaru — odświeżam wynik...");
      } else if (baseRecords.length) {
        refreshFromBaseRecords();
      }
    }
  });
  $("undoPolygonPoint").addEventListener("click", () => {
    if (polygonClosed) polygonClosed = false;
    else if (polygonPoints.length) polygonPoints.pop();
    drawPolygonOverlay();
    if (polygonClosed && polygonPoints.length >= 3) scheduleSpatialAutoSearch("Zmieniono dowolny obszar — odświeżam wynik...");
    else refreshFromBaseRecords();
  });
  $("clearPolygon").addEventListener("click", () => {
    polygonPoints = [];
    polygonClosed = false;
    if (polygonLayer) polygonLayer.clearLayers();
    drawPolygonOverlay();
    scheduleSpatialAutoSearch("Wyczyszczono dowolny obszar — odświeżam wynik...");
  });
  // --- Wyszukiwanie po całej gminie (Etap 4) ---
  async function loadVoivodeships() {
    try {
      const res = await fetch("/api/teryt/voivodeships");
      if (!res.ok) throw new Error("Brak listy województw");
      const list = await res.json();
      if (signal.aborted) return;
      const sel = $("gmina_voivodeship");
      sel.innerHTML = '<option value="">— wybierz —</option>' + list.map(v => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)}</option>`).join("");
      $("gmina_retry").hidden = true;
    } catch (e) {
      if (signal.aborted) return;
      $("gmina_retry").hidden = false;
      $("status").textContent = "Nie udało się pobrać listy województw.";
    }
  }

  function resetGminaSelect(selectId, placeholderText) {
    const sel = $(selectId);
    const placeholder = root.ownerDocument.createElement("option");
    placeholder.value = "";
    placeholder.textContent = placeholderText;
    sel.replaceChildren(placeholder);
    sel.disabled = true;
  }

  $("gmina_voivodeship")?.addEventListener("change", async () => {
    resetGminaSelect("gmina_powiat", "— najpierw wybierz województwo —");
    resetGminaSelect("gmina_gmina", "— najpierw wybierz powiat —");
    resetGminaSelect("gmina_miejscowosc", "— najpierw wybierz gminę —");
    clearSelectedPlace();
    const woj = $("gmina_voivodeship").value;
    if (!woj) return;
    try {
      const res = await fetch(`/api/teryt/powiaty?voivodeship=${encodeURIComponent(woj)}`);
      if (!res.ok) throw new Error("Brak listy powiatów");
      const list = await res.json();
      if (signal.aborted || $("gmina_voivodeship").value !== woj) return;
      const sel = $("gmina_powiat");
      sel.innerHTML = '<option value="">— wybierz —</option>' + list.map(p => `<option value="${escapeHtml(p.name)}">${escapeHtml(p.name)}</option>`).join("");
      sel.disabled = false;
    } catch (e) {
      $("status").textContent = "Nie udało się pobrać listy powiatów — spróbuj ponownie.";
    }
  });

  $("gmina_powiat")?.addEventListener("change", async () => {
    resetGminaSelect("gmina_gmina", "— najpierw wybierz powiat —");
    resetGminaSelect("gmina_miejscowosc", "— najpierw wybierz gminę —");
    clearSelectedPlace();
    const woj = $("gmina_voivodeship").value;
    const pow = $("gmina_powiat").value;
    if (!woj || !pow) return;
    try {
      const res = await fetch(`/api/teryt/gminy?voivodeship=${encodeURIComponent(woj)}&powiat=${encodeURIComponent(pow)}`);
      if (!res.ok) throw new Error("Brak listy gmin");
      const list = await res.json();
      if (signal.aborted || $("gmina_voivodeship").value !== woj || $("gmina_powiat").value !== pow) return;
      const sel = $("gmina_gmina");
      sel.innerHTML = '<option value="">— wybierz —</option>' + list.map(g => `<option value="${escapeHtml(g.gmina_name)}" data-teryt6="${escapeHtml(g.teryt6)}" data-display="${escapeHtml(g.name)}">${escapeHtml(g.name)}</option>`).join("");
      sel.disabled = false;
    } catch (e) {
      $("status").textContent = "Nie udało się pobrać listy gmin — spróbuj ponownie.";
    }
  });

  async function loadMiejscowosciForSelectedGmina() {
    resetGminaSelect("gmina_miejscowosc", "— najpierw wybierz gminę —");
    const woj = $("gmina_voivodeship").value;
    const pow = $("gmina_powiat").value;
    const gmi = $("gmina_gmina").value;
    const gmiOpt = $("gmina_gmina").selectedOptions[0];
    const gmiTeryt6 = gmiOpt?.dataset.teryt6 || "";
    if (!woj || !pow || !gmi) return;
    try {
      const res = await fetch(`/api/teryt/miejscowosci?voivodeship=${encodeURIComponent(woj)}&powiat=${encodeURIComponent(pow)}&gmina=${encodeURIComponent(gmi)}&gmina_teryt=${encodeURIComponent(gmiTeryt6)}`);
      if (!res.ok) throw new Error("Brak listy miejscowości");
      const list = await res.json();
      if (signal.aborted || $("gmina_gmina").selectedOptions[0] !== gmiOpt) return;
      const sel = $("gmina_miejscowosc");
      sel.innerHTML = '<option value="">— wybierz —</option>' + list.map(m => `<option value="${escapeHtml(m.name)}" data-teryt="${escapeHtml(m.teryt || "")}">${escapeHtml(m.name)}</option>`).join("");
      sel.disabled = false;
    } catch (e) {
      $("status").textContent = "Nie udało się pobrać listy miejscowości — spróbuj ponownie.";
    }
  }

  function clearSelectedPlace() {
    stopSearch();
    selectedPlace = null;
    $("city").value = "";
    $("teryt").value = "";
    clearMapAnalysisContext();
  }

  $("gmina_gmina")?.addEventListener("change", async () => {
    clearSelectedPlace();
    await loadMiejscowosciForSelectedGmina();
  });

  $("gmina_miejscowosc")?.addEventListener("change", async () => {
    stopSearch();
    selectedPlace = null;
    const opt = $("gmina_miejscowosc").selectedOptions[0];
    const cityName = opt?.value || "";
    $("city").value = cityName;
    $("teryt").value = opt?.dataset.teryt || "";
    if ($("voivodeship")) $("voivodeship").value = $("gmina_voivodeship").value || "";
    if ($("powiat")) $("powiat").value = $("gmina_powiat").value || "";
    if ($("gmina")) $("gmina").value = $("gmina_gmina").value || "";
    cityChangedManually = false;
    clearMapAnalysisContext();
    if (!cityName) return;
    const it = await resolvePlaceCoordinates({
      city: cityName,
      teryt: opt?.dataset.teryt || "",
      voivodeship: $("gmina_voivodeship").value || "",
      powiat: $("gmina_powiat").value || "",
      gmina: $("gmina_gmina").value || "",
    });
    if (signal.aborted || $("gmina_miejscowosc").selectedOptions[0] !== opt || $("gmina_mode").checked) return;
    selectedPlace = it;
    if (it.teryt) $("teryt").value = it.teryt;
    if (isValidPolandPoint(it.lat, it.lon) && map) {
      map.setView([Number(it.lat), Number(it.lon)], 13);
      scheduleVisualRefresh();
    }
    const centerNote = isValidPolandPoint(it.lat, it.lon) ? " Mapa została ustawiona na miejscowość." : "";
    $("status").textContent = `Wybrano miejscowość: ${cityName}.${centerNote} Kliknij „Szukaj”, aby pobrać dane.`;
  });

  function applyStreetScope() {
    const show = Boolean(location?.place && location.street && !$("gmina_mode").checked && $("layer").value === "lokale");
    $("wholePlaceWrap").classList.toggle("hidden", !show);
    $("street").disabled = show && $("whole_place").checked;
  }

  function applySharedLocation() {
    $("gminaPickerWrap").classList.add("hidden");
    $("cityFieldWrap").classList.add("hidden");
    const whole = $("gmina_mode");
    whole.disabled = !location?.place;
    if (!location?.place) whole.checked = Boolean(location);
    const place = whole.checked ? null : location?.place;
    const land = $("layer").value === "dzialki";
    $("city").value = place?.name ?? "";
    $("teryt").value = place ? (place.terc7 ?? location.gmina.terc7).slice(0, 6) : "";
    // The land modes use this field for cadastral descriptions, never for an address.
    $("street").value = place && !land ? streetName(location.street) : "";
    $("street").readOnly = !land;
    $("streetFieldWrap").classList.toggle("hidden", !place || (!land && !location?.street));
    applyStreetScope();
    const point = location?.point;
    selectedPlace = point && (whole.checked || point.role !== "area")
      ? { lat: point.lat, lon: point.lon, city: place?.name, teryt: $("teryt").value } : null;
    $("status").textContent = location
      ? (whole.checked ? "Zakres RCN: cała gmina " + (location.canonicalGmina ?? location.gmina).name + "." : "Zakres RCN: " + place.name + ".")
      : "Wybierz lokalizację w module Start.";
    const view = locationMapView(point);
    if (map && view) map.setView(view.center, view.zoom, { animate: false });
  }

  function applyGminaModeVisibility() {
    if (shared) { applySharedLocation(); return; }
    const active = $("gmina_mode").checked;
    $("miejscowoscFieldWrap").classList.toggle("hidden", active);
    $("streetFieldWrap").classList.toggle("hidden", active);
    if (active) {
      clearSelectedPlace();
      $("street").value = "";
      $("status").textContent = "Wybierz województwo, powiat i gminę, a następnie kliknij „Szukaj”.";
    } else if ($("gmina_gmina")?.value) {
      // Gmina była już wybrana — odtwórz listę miejscowości zamiast zostawiać ją
      // zablokowaną aż do odświeżenia strony.
      loadMiejscowosciForSelectedGmina();
      $("status").textContent = "Wybierz miejscowość, a następnie kliknij „Szukaj”.";
    } else {
      resetGminaSelect("gmina_miejscowosc", "— najpierw wybierz gminę —");
      $("status").textContent = "Wybierz województwo, powiat, gminę i miejscowość, a następnie kliknij „Szukaj”.";
    }
  }

  if (shared) {
    const note = locationNotice(root.ownerDocument, context, locationLine(location));
    $("rcn-filters-title").after(note, $("gminaModeWrap"));
    $("gminaModeWrap").classList.toggle("hidden", !location?.place);
  }
  $("gmina_mode")?.addEventListener("change", applyGminaModeVisibility);
  $("whole_place").addEventListener("change", () => {
    applyStreetScope();
    $("status").textContent = "Zmieniono zakres RCN. Kliknij „Szukaj”, aby odświeżyć wynik.";
  });
  $("gmina_retry").addEventListener("click", loadVoivodeships);

  $("searchBtn").addEventListener("click", () => { similarMode = false; search(); });
  $("similarBtn").addEventListener("click", () => { similarMode = true; search(); });
  $("clearBtn").addEventListener("click", clearFilters);
  $("includeTentative").addEventListener("change", () => {
    tentativeRatesByMode[activeModuleFromInputs()] = $("includeTentative").checked;
    refreshCalculatedOnly();
  });
  $("exportBtn").addEventListener("click", async () => {
    const analysis = lastAnalysis;
    if (!analysis.rows.length) {
      $("status").textContent = "Brak rekordów do eksportu XLSX.";
      return;
    }
    const streets = calcClientStats(analysis.records, analysis.active).streets;
    const stages = lastDiagnostics?.audit_stages ?? [];
    try {
      $("status").textContent = "Przygotowuję eksport XLSX z aktualnej analizy...";
      const xlsx = await loadXlsx(root.ownerDocument);
      signal.throwIfAborted();
      saveDownload(rcnWorkbookBlob(xlsx, rcnWorkbook(xlsx, analysis, streets, stages)), "rcn_wyniki.xlsx");
      $("status").textContent = "Wyeksportowano XLSX: " + analysis.records.length + " stawek w analizie.";
    } catch (err) {
      if (!signal.aborted) $("status").textContent = "Błąd eksportu XLSX: " + (err?.message || err);
    }
  });

  function saveDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = root.ownerDocument.createElement("a");
    link.href = url;
    link.download = filename;
    root.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  function displayedReportParams() {
    return Object.fromEntries(new URLSearchParams(renderedQuery));
  }

  function refreshOffersReport() {
    if (!shared) return null;
    const { offers, selectedOffers, reason } = matchOffersReport({
      location, params: displayedReportParams(), records: lastRecords.length, demo,
    });
    const include = $("includeOffers");
    const scope = $("reportOffersScope");
    include.disabled = !offers || exportingWord;
    if (!offers) include.checked = false;
    $("reportOffersScopeLabel").hidden = !include.checked;
    scope.disabled = !include.checked || exportingWord;
    if (offers) {
      const [allOption, selectedOption] = scope.options;
      allOption.textContent = "Wszystkie wyniki (" + fmtNum(offers.count, 0) + ")";
      selectedOption.textContent = "Tylko zaznaczone (" + fmtNum(selectedOffers?.count ?? 0, 0) + ")";
    }
    const report = include.checked && scope.value === "selected" ? selectedOffers : offers;
    $("reportOffersStatus").textContent = reason ?? (report
      ? "Gotowe do dołączenia · " + offerCount(report.count) + " · " + report.propertyType + " · " + report.areaFilter + "."
      : "Zaznacz co najmniej jedną ofertę w module Oferty.");
    return report;
  }

  if (shared) {
    $("includeOffers").addEventListener("change", refreshOffersReport);
    $("reportOffersScope").addEventListener("change", refreshOffersReport);
  }

  $("pdfBtn").addEventListener("click", async () => {
    if (exportingWord || signal.aborted) return;
    const analysis = lastAnalysis;
    const records = wordExportRecords(analysis, isBuiltLandModule());
    if (!analysis.rows.length) {
      $("status").textContent = "Brak rekordów do raportu Word.";
      return;
    }
    const includeOffers = shared && $("includeOffers").checked;
    const offers = refreshOffersReport();
    if (includeOffers && !offers) {
      $("status").textContent = $("reportOffersStatus").textContent;
      return;
    }
    exportingWord = true;
    $("pdfBtn").disabled = true;
    refreshOffersReport();
    try {
      $("status").textContent = "Przygotowuję raport Word...";
      const reportParams = displayedReportParams();
      const compact = demo || analysis.active.count < 3;
      const cfb = (await loadXlsx(root.ownerDocument)).CFB;
      signal.throwIfAborted();
      let blob;
      if (compact) {
        blob = demoRcnWord({ records, stats: { price_m2_count: analysis.active.count }, params: reportParams, demo }, cfb, window);
      } else {
        const res = await fetch("/api/export_current.docx", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ records, params: reportParams }),
        });
        if (!res.ok) throw new Error(await res.text() || "Błąd raportu Word");
        blob = await res.blob();
      }
      blob = await prepareRcnWord(blob, includeOffers ? offers : null, reportParams, cfb, window, records, analysis);
      signal.throwIfAborted();
      const filename = !includeOffers ? "raport_rcn.docx"
        : offers.scope === "selected" ? "raport_rcn_z_zaznaczonymi_ofertami.docx" : "raport_rcn_z_ofertami.docx";
      saveDownload(blob, filename);
      $("status").textContent = includeOffers ? "Wygenerowano raport Word z analizą ofert." : "Wygenerowano raport Word.";
    } catch (err) {
      if (!signal.aborted) $("status").textContent = "Błąd raportu Word: " + (err?.message || err);
    } finally {
      exportingWord = false;
      if (!signal.aborted) {
        $("pdfBtn").disabled = false;
        refreshOffersReport();
      }
    }
  });


  initDaySlider();
  if ($("exclude_outliers")) $("exclude_outliers").checked = true;
  if ($("function") && $("layer")?.value === "lokale") $("function").value = "mieszkalna";
  updateSubjectAreaFilterMode();
  initMap();
  window.addEventListener("resize", scheduleVisualRefresh, { signal });
  setupCitySuggestions();
  setupModuleTabs();
  scheduleVisualRefresh();


  // Zwykłe filtry i zakres czasu nie odświeżają już automatycznie pełnego wyniku.
  // Automatyczne odświeżanie zostaje wyłącznie dla zmian obszaru na mapie.
  ["street", "market", "right", "function", "land_use", "building_type", "land_record_mode", "exclude_outliers", "subject_area", "subject_value", "price_m2_min", "price_m2_max", "area_tolerance", "w_area", "w_location", "w_market"].forEach(id => {
    const el = $(id);
    if (!el) return;
    const markChanged = () => {
      $("status").textContent = "Zmieniono filtr. Kliknij „Szukaj”, aby odświeżyć wynik.";
    };
    el.addEventListener("change", markChanged);
    el.addEventListener("input", markChanged);
  });

  ["subject_area", "subject_area_filter_mode", "subject_area_min", "subject_area_max", "area_tolerance", "price_m2_min", "price_m2_max"].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", refreshSubjectAreaFilter);
    el.addEventListener("input", refreshSubjectAreaFilter);
  });

  ["subject_value", "subject_building_area"].forEach(id => {
    const el = $(id);
    if (!el) return;
    const recalc = () => {
      refreshCalculatedOnly();
      $("status").textContent = "Zmieniono wartość analizowanej nieruchomości — przeliczono statystyki.";
    };
    el.addEventListener("change", recalc);
    el.addEventListener("input", recalc);
  });

  $("radius_m").disabled = !$("use_radius").checked;

  // Bez tego wywołania nowy panel wyboru lokalizacji (Lokale) pozostawał w stanie
  // "surowego" HTML aż do pierwszego ręcznego przełączenia zakładki — setModule()
  // wcześniej uruchamiał się dopiero przy kliknięciu w moduł albo czyszczeniu filtrów,
  // nigdy przy samym otwarciu strony.
  setModule($("layer")?.value === "dzialki" ? activeModuleFromInputs() : "lokale");
  if (shared) {
    const unsubscribeOffers = subscribeOffersReport(refreshOffersReport);
    signal.addEventListener("abort", unsubscribeOffers, { once: true });
  }
}
