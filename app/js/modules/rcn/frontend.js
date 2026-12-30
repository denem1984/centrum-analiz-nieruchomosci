import { areaGroups, asFiniteNumber, codeLabel, hasAddress, haversine, marketKind, parcelLabel, planLabel, precinctOf, prepareRcnRecords, rateExtrema, rateLabel, rateReason, recordKey, reviewRcnRows, skipKey } from "./records.js";
import { landArea, rateSuffix, rcnSample, selectRcnRates, wordExportRecords } from "./rates.js";
import { collectAreas, serviceQueries, withoutOutliers } from "./collect.js";
import { applyBuiltUnit, BUILT_UNITS, excludeExtremes, footprintArea, hasOtherBuildings, missingFloorsFirst, subjectUnit, transactionKey, usableArea } from "./built-unit.js";
import { createSearchApi } from "../dzialki/search.js";
import { createFloorsQueue, premisesBuilding, subjectHouse, transactionHouse, waitForFloors } from "./building-floors.js";
import { createPlanZones, inPlanGroup, needsPlanZone, PLAN_GROUPS, planGroupOf, planText, zoneLabel } from "./plan-zone.js";
import { plotSize } from "./plot-size.js";
import { subjectPlot, subjectPlotText } from "./subject-plot.js";
import { similarHouseValue } from "./house-value.js";
import { homeCandidates, PREMISES_HOME, premisesQuery } from "./premises-homes.js";
import { comparePairs, MAX_PAIRS, pairAmount, pairCorrection, PAIR_FEATURES, PAIR_RATINGS, pairReport, pairSummary, PLOT_FACTS, plotFacts } from "./pairs.js";
import { actPriceText, originalRate, priceTrend, readUpdate, signedPercent, trendText, updateRates, updateText } from "./price-update.js";
import { hasPrices, HOME_BUILDINGS, homesOnly, priceChartConfig, priceSeries } from "./price-chart.js";
import { keepOrder } from "./report-word-similar.js";
import { areaFilterMode, filterByArea } from "./similar-filter.js";
import { filtersText } from "./report-filters.js";
import { rankSimilar, serviceWeights, similarityWeights } from "./similarity.js";
import { rcnWorkbook, rcnWorkbookBlob } from "./report-xlsx.js";
import { locationLine, locationNotice, streetName } from "../../location/shared.js";
import { clearTypedSubject, saveSubjectType, saveTypedSubject, typedSubject } from "../../location/typed-subject.js";
import { matchOffersReport, offerType, subscribeOffersReport } from "../../location/market-report.js";
import { combinedReport, distanceText, percentDifference, reportNumber, subjectDistance, subjectRateText, transactionReport, wholeAmount } from "../../location/combined-report.js";
import { mountMapLayerPanel } from "../../location/map-layer-panel.js";
import { POLAND_VIEW, locationMapView } from "../../location/map-view.js";
import { enablePreciseMapZoom, MAP_ZOOM_OPTIONS } from "../../location/map-zoom.js";
import { fitOpenMapPopup, mapPopupOptions } from "../../location/map-popup.js";
import { loadXlsx } from "../oferty/export.js";
import { offerCount } from "../oferty/results.js";
import { createOffersClient } from "../oferty/client.js";
import { createOffersDemoFetch } from "../oferty/demo.js";
import { fetchOffers, gapFact, gapMedians, offersGap, offersTarget } from "./offers-gap.js";
import { demoRcnWord, prepareRcnWord } from "./report-word.js";
import { chartImage } from "./report-word-chart.js";
import { subjectLocationRequest, withSubjectDistance } from "./report-word-location.js";
import { compareSubject, similarText } from "./report-word-subject.js";
import { priceChartText } from "./report-word-text.js";
import { streetViewUrl } from "../dzialki/map-tools.js";
import { groupByPoint, mountPointMenu, pointColors, recordPlace, similarItem } from "./map-points.js";
import { similarQueue } from "../../location/similar-queue.js";

// Pominięte transakcje obowiązują do odznaczenia, „Wyczyść” albo odświeżenia strony, także po wyjściu z zakładki.
const excludedTransactionKeys = new Set();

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

// Dodatkowe dane po chwilowej odmowie usługi: ponowienie po minucie, najwyżej dwa razy na wyszukiwanie.
const SERVICE_RETRY_MS = 60_000, SERVICE_RETRIES = 2;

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
      $("outliersWrap")?.classList.remove("hidden");
      $("exclude_outliers").checked = true;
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
    $("price_change").value = "";
    $("price_date").value ||= dateISO(new Date());
    resultQuery = renderedQuery = "";
    renderPriceUpdate();
    $("rcn-scope-warning").hidden = true;
    renderRows([]);
    renderUnitCounts([]);
    loadFloors("", []);
    renderMap([]);
    renderStreets([]);
    renderCharts([]);
    $("stats").innerHTML = "";
    updatePairKeys();
    renderPairs();

    const moduleLabel = module === "lokale" ? "Lokale" : (module === "grunt_zabudowany" ? "Grunt zabudowany" : "Grunt niezabudowany");
    updateModulePresentation(module);

    // Jeśli te same kryteria (moduł + lokalizacja + filtry, niezależnie od zakresu dat)
    // były już wyszukane wcześniej w tej sesji — np. wracamy z Gruntów do Lokali po tym
    // samym wyszukiwaniu — przywracamy wynik z krótkotrwałej pamięci przeglądarki
    // zamiast pytać serwer od nowa. To ten sam bufor, co przy zmianie zakresu dat.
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
      saveSubjectType(location, subjectOfferType());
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

  function builtUnit() {
    return isBuiltLandModule() ? $("built_unit")?.value || "none" : "";
  }

  // Bez jednostki porównawczej liczą się tylko ceny całych transakcji.
  const priceOnly = () => builtUnit() === "none";

  const unitButtons = [...$("unitChoice").querySelectorAll("button")];

  function builtSubject(unit = builtUnit()) {
    return subjectUnit(unit, {
      usable: $("subject_building_area")?.value, footprint: $("subject_footprint_area")?.value, floors: $("subject_floors")?.value,
    });
  }

  function withBuiltUnit(records, unit) {
    return unit ? applyBuiltUnit(records, unit, { floors: manualFloors, found: floorsQueue.found }) : records;
  }

  function renderBuiltUnit() {
    const unit = builtUnit(), built = Boolean(unit);
    $("builtUnitModule").classList.toggle("hidden", !built);
    $("includeTentativeWrap").classList.toggle("hidden", built);
    const subject = builtSubject();
    $("premises_homes").closest("label")?.classList.toggle("hidden", unit !== "usable");
    // Wszystkie dane domu wpisuje się raz, a wybrana jednostka sama bierze z nich potrzebne.
    const names = { subject_building_area: "usable", subject_footprint_area: "footprint", subject_floors: "floors" };
    for (const [id, name] of Object.entries(names)) $(id).classList.toggle("missing-value", subject.missing.includes(name));
    for (const button of unitButtons) button.setAttribute("aria-pressed", String(button.dataset.unit === unit));
    for (const id of ["price_m2_min", "price_m2_max", "subject_area_filter_mode"]) $(id).closest("label")?.classList.toggle("hidden", priceOnly());
    renderUnitStatus(subject);
    rememberHouseArea();
    loadSubjectHouse(unit);
    updateSubjectAreaFilterMode();
  }

  // Dane mojego domu z ewidencji, raz dla wybranej lokalizacji i tylko w puste pola. Można je zmienić ręcznie.
  let subjectAsked = false, subjectRetries = 0;
  async function loadSubjectHouse(unit) {
    const fields = [["subject_footprint_area", "footprint"], ["subject_floors", "floors"]];
    if (subjectAsked || demo || !unit || !["parcel", "address"].includes(location?.point?.role)
      || fields.some(([id]) => $(id).value)) return;
    subjectAsked = true;
    const house = await subjectHouse(location, { signal }).catch(() => {
      // Usługa nie odpowiedziała: kolejna próba za minutę, najwyżej 5 razy.
      if (subjectRetries++ < 5) later(() => { subjectAsked = false; loadSubjectHouse(builtUnit()); }, 60_000);
      return null;
    });
    if (signal.aborted || !house || fields.some(([id]) => $(id).value)) return;
    for (const [id, name] of fields) if (house[name]) $(id).value = house[name];
    renderBuiltUnit();
    if (resultQuery) refreshFromBaseRecords({ keepView: true });
  }

  // Wartość z podobnych domów w tej samej jednostce. Kondygnacje dzielą domy na dwie grupy tam, gdzie wchodzą do wzoru.
  function similarValue(records) {
    const unit = builtUnit();
    if (!unit) return null;
    return similarHouseValue(records, { area: builtSubject().area, floors: unit === "converted" ? Number($("subject_floors").value) : null, distanceOf });
  }

  function floorsProgress(rows = floorRows) {
    if (homesLoading()) return "Pobieram domy sprzedane jako lokale.";
    const done = rows.filter(row => floorsQueue.known(transactionKey(row))).length;
    if (done === rows.length || !floorsQueue.running || floorsQueue.stopped) return "";
    return "Uzupełniam dane domów: " + done + " z " + rows.length + ".";
  }

  // Raport PDF czeka na wszystkie transakcje, a potem na te dane domów, których potrzebuje wybrana jednostka.
  function dataProgress() {
    return currentSearch ? (fillProgress || "Pobieram transakcje") + "." : floorsProgress(neededRows) || (planGroup ? zonesProgress() : "");
  }

  function renderUnitStatus(subject = builtSubject()) {
    $("builtUnitStatus").textContent = [
      subject.multiStorey ? "Mój dom ma więcej niż jedną kondygnację, wybierz pow. zabudowy i kondygnacje."
        : subject.area ? "Powierzchnia porównawcza: " + fmtNum(subject.area) + " m²." : "",
      floorRows.length && floorsQueue.stopped ? "Nie udało się pobrać danych domów" + (floorsQueue.retrying ? ", ponowię za minutę." : ".")
        : floorsProgress(),
      homesWanted() && homes.failed ? "Nie udało się pobrać domów sprzedanych jako lokale" + (homesTimer ? ", ponowię za minutę." : ".") : "",
    ].filter(Boolean).join(" ");
  }

  function unitPriceValue(record) {
    const active = record?.rate_class === "confirmed"
      || (record?.rate_class === "unconfirmed" && $("includeTentative")?.checked);
    return active ? record.comparable_rate : null;
  }

  // Cena za m² do opisu transakcji. Przy samych cenach byłoby to powtórzenie ceny.
  const shownRate = record => record?.built_unit === "none" ? null : unitPriceValue(record);

  function unitPriceQuality(record) {
    return record?.rate_class ? rateReason(record) || rateLabel(record) : "";
  }

  function buildingUnitPriceDescription(record) {
    const value = shownRate(record);
    return fmtMoney(record.price) + (value == null ? "" : " · " + fmtMoney(value) + "/m² " + BUILT_UNITS[record.built_unit].short);
  }

  function builtLandAreaDetails(record) {
    return [["Pow. użytkowa", usableArea(record), " m²"], ["Pow. zabudowy", footprintArea(record), " m²"], ["Kondygnacje", record.building_floors, ""]]
      .filter(([, value]) => value).map(([label, value, suffix]) => label + ": <b>" + fmtNum(value) + suffix + "</b>");
  }

  function currentUnitPriceLabel() {
    if (priceOnly()) return "Średnia cena transakcji";
    return $("layer")?.value === "dzialki"
      ? (($("land_record_mode")?.value === "built_land")
        ? "Średnia cena/m² " + (BUILT_UNITS[builtUnit()]?.short || "")
        : "Średnia cena/m² gruntu niezabudowanego")
      : "Średnia cena/m²";
  }

  function updateModulePresentation(module) {
    const built = module === "grunt_zabudowany";
    const unbuilt = module === "grunt_niezabudowany";
    const setText = (id, value) => { const element = $(id); if (element) element.textContent = value; };
    setText("transactionsTitle", built ? "Transakcje grunt + budynki" : "Transakcje");
    setText("subjectAreaFieldLabel", unbuilt ? "Powierzchnia działki m²" : "Powierzchnia m²");
    setText("subjectValueFieldLabel", built ? "Cena mojej nieruchomości" : "Wartość nieruchomości");
    renderBuiltUnit();
  }

  function firstDefined(...values) {
    for (const v of values) {
      if (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v))) return Number(v);
    }
    return null;
  }

  let resultQuery = "";
  let exporting = false;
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
  const SEARCH_CACHE_MAX_RECORDS = 200_000;
  const TABLE_PAGE = 500;
  // Usługa wpisuje do Worda każdą transakcję (ok. 0,1 MB pamięci na wiersz) i przy tysiącach przestaje odpowiadać.
  const WORD_MAX_RECORDS = 1000;
  const textOrder = new Intl.Collator("pl", { sensitivity: "base", numeric: true });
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
  let streetSort = { key: "count", dir: -1 };
  let selectedKeys = new Set();
  let tableRecords = [], tableStart = 0, allRows = [], tableView = null, similarKeys = new Set(), onlyStreet = null, mapHits = [], pointLayers = [], chartRecords = [], chartStreet = null;
  const manualFloors = new Map();
  // floorRows: wszystkie domy do uzupełnienia, neededRows: te, których potrzebuje wybrana jednostka.
  let floorRows = [], neededRows = [], neededReady = true;
  const neededKnown = () => neededRows.every(row => floorsQueue.known(transactionKey(row)));
  let chosenAreaMode = null;
  const floorsQueue = createFloorsQueue({ keyOf: transactionKey, signal,
    load: row => row.premises_home ? premisesBuilding(row, { signal }) : transactionHouse(row, { signal }),
    onProgress: showProgress, onDone: showFoundFloors });

  // Strefy planu ogólnego dla działek bez przeznaczenia w rejestrze. Filtr „wpis lub strefa” działa na pobranych transakcjach.
  let zoneRows = [], planGroup = "";
  const loadZone = createPlanZones({ signal });
  const zonesQueue = createFloorsQueue({ keyOf: transactionKey, signal, load: loadZone, onProgress: renderZoneStatus, onDone: showFoundZones });
  const isUnbuiltLandModule = () => $("layer")?.value === "dzialki" && !isBuiltLandModule();
  const awaitsZone = row => zoneRows.length > 0 && needsPlanZone(row) && !zonesQueue.known(transactionKey(row));
  const withPlotFacts = rows => !isUnbuiltLandModule() ? rows : rows.map(row => ({ ...row, plot: plotSize(row),
    ...(needsPlanZone(row) ? { plan_zone: zonesQueue.found.get(transactionKey(row)) ?? "" } : {}) }));

  // Wymiary i strefa działki ze Startu, pobierane raz i liczone jak przy transakcjach.
  let myPlot, myPlotAsked = false, myPlotRetries = 0;
  const renderMyPlot = () => { $("subjectPlot").textContent = isUnbuiltLandModule() ? subjectPlotText(myPlot) : ""; };
  async function loadMyPlot() {
    renderMyPlot();
    if (myPlotAsked || demo || location?.point?.role !== "parcel" || !isUnbuiltLandModule()) return;
    myPlotAsked = true;
    try {
      myPlot ??= await subjectPlot(location.parcel?.id, { signal });
      if (signal.aborted || !myPlot) return;
      renderMyPlot();
      updatePairFacts();
      myPlot.plan_zone = await loadZone(myPlot);
      if (signal.aborted) return;
      renderMyPlot();
      updatePairFacts();
    } catch {
      // Usługa nie odpowiedziała: kolejna próba za minutę, najwyżej 5 razy.
      if (!signal.aborted && myPlotRetries++ < 5) later(() => { myPlotAsked = false; loadMyPlot(); }, 60_000);
    }
  }

  function zonesProgress() {
    const done = zoneRows.filter(row => zonesQueue.known(transactionKey(row))).length;
    return done === zoneRows.length || !zonesQueue.running || zonesQueue.stopped ? "" : "Uzupełniam strefy planu ogólnego: " + done + " z " + zoneRows.length + ".";
  }

  function renderZoneStatus() {
    $("planZoneStatus").textContent = zoneRows.length && zonesQueue.stopped
      ? "Nie udało się pobrać stref planu ogólnego" + (zonesQueue.retrying ? ", ponowię za minutę." : ".") : zonesProgress();
  }

  function showFoundZones() {
    renderZoneStatus();
    if (signal.aborted || !resultQuery || !zoneRows.length) return;
    const message = $("status").textContent;
    refreshFromBaseRecords({ keepView: true });
    // Same strefy nie zmieniają wyniku, a przy filtrze zmienia się liczba transakcji.
    if (!planGroup) $("status").textContent = message;
  }

  // Wybór w filtrze pasuje do pobranych danych, gdy nie wymaga nowego pytania do rejestru cen.
  function updatePlanGroup() {
    const value = $("plan_use").value, group = planGroupOf(value);
    const matches = (new URLSearchParams(resultQuery).get("plan_use") ?? "") === (group ? "" : value);
    if (matches) planGroup = group;
    return matches;
  }

  function purposeText() {
    const { plan_use: use } = displayedReportParams();
    return planGroup ? PLAN_GROUPS[planGroup].label + " (wpis w rejestrze lub strefa planu ogólnego)" : use === "brak" ? "bez wpisu w rejestrze" : planLabel(use);
  }

  function reportFilters() {
    const unit = builtUnit();
    return filtersText(displayedReportParams(), { unit, unitArea: builtSubject(unit).area,
      label: (id, value) => [...$(id).options].find(option => option.value === value)?.textContent.trim() });
  }

  // Wyniki wybranej jednostki nie czekają na dane potrzebne tylko do policzenia pozostałych.
  function showProgress() {
    renderUnitStatus();
    if (neededReady || !neededKnown()) return;
    neededReady = true;
    if (neededRows.length < floorRows.length) showFoundFloors();
  }

  // Wpisywanej właśnie liczby nie przerywamy odświeżeniem tabeli.
  function showFoundFloors() {
    if (signal.aborted || !resultQuery || !floorRows.length) return;
    if (root.activeElement?.classList?.contains("rcn-floors")) setTimeout(showFoundFloors, 1000);
    else refreshFromBaseRecords({ keepView: true });
  }

  // Domy sprzedane jako lokale pobieramy osobno, dopiero po zaznaczeniu pola, dla tego samego obszaru i okresu.
  const NO_HOMES = Object.freeze({ query: "", rows: [], loading: false, failed: false, request: null });
  let homes = NO_HOMES, homesTimer = null, homesRetries = 0;

  function homesWanted() {
    const type = new URLSearchParams(resultQuery).get("building_type");
    return !demo && builtUnit() === "usable" && $("premises_homes").checked && Boolean(resultQuery) && (!type || /\bmieszkalny\b/.test(type));
  }

  const homesLoading = () => homesWanted() && homes.query === resultQuery && homes.loading;

  // Kandydaci razem z gruntami zabudowanymi. Które lokale są domami, rozstrzyga applyBuiltUnit.
  const analysedRecords = (unit = builtUnit()) => unit === "usable" && homesWanted() && homes.query === resultQuery && homes.rows.length
    ? baseRecords.concat(homes.rows).sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? ""))) : baseRecords;

  async function loadHomes() {
    if (!homesWanted() || homes.query === resultQuery) return;
    homes.request?.abort();
    const request = new AbortController(), rows = [];
    const own = homes = { query: resultQuery, rows, loading: true, failed: false, request };
    const stop = AbortSignal.any([signal, request.signal]);
    try {
      const result = await collectAreas(query => requestPage(query, stop), serviceQueries(premisesQuery(own.query)),
        records => { for (const row of homeCandidates(records, own.query)) rows.push(row); });
      own.failed = Boolean(result.error);
    } catch {
      own.failed = true;
    }
    own.loading = false;
    if (own === homes && own.failed && homesRetries < SERVICE_RETRIES) {
      homesTimer = later(() => {
        homesTimer = null;
        homesRetries++;
        if (own !== homes || !homesWanted()) return;
        homes = NO_HOMES;
        loadHomes();
        renderUnitStatus();
      }, SERVICE_RETRY_MS);
    }
    if (own === homes && !signal.aborted && homesWanted()) refreshFromBaseRecords({ keepView: true });
  }

  // Domy do uzupełnienia z ewidencji. Te bez położenia lub zabudowy bierzemy z całego okresu,
  // bo bez tych danych nie przechodzą do dalszych filtrów.
  function rowsToFill(unit, candidates) {
    if (demo || !unit) return [];
    const byFootprint = ["footprint", "converted"].includes(unit), rows = new Map();
    for (const row of applyDateFilter(baseRecords)) {
      if (row.lat == null || row.lon == null || byFootprint && !footprintArea(row)) rows.set(transactionKey(row), row);
    }
    if (analysedRecords(unit) !== baseRecords) for (const row of applyDateFilter(homes.rows)) rows.set(transactionKey(row), row);
    for (const row of byFootprint ? candidates : []) {
      const key = transactionKey(row);
      if (!rows.has(key) && (hasOtherBuildings(row) || !manualFloors.has(key) && row.building_estimated_area_complete !== true)) rows.set(key, row);
    }
    return [...rows.values()];
  }

  // Liczby przy wszystkich jednostkach wymagają kondygnacji, więc uzupełniamy je także przed wyborem jednostki.
  function loadFloors(unit, candidates) {
    neededRows = rowsToFill(unit, candidates);
    const rows = new Map(neededRows.map(row => [transactionKey(row), row]));
    if (unit && unit !== "converted") {
      for (const row of rowsToFill("converted", candidateRecords("converted"))) if (!rows.has(transactionKey(row))) rows.set(transactionKey(row), row);
    }
    floorRows = [...rows.values()];
    neededReady = neededKnown();
    floorsQueue.set(floorRows);
    zoneRows = demo || !isUnbuiltLandModule() ? [] : candidates.filter(needsPlanZone);
    zonesQueue.set(zoneRows);
    renderZoneStatus();
    loadMyPlot();
  }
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
    applyDatePreset(12);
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
    const size = () => searchResultsCache.reduce((sum, e) => sum + e.records.length, 0);
    while (searchResultsCache.length > 1 && size() > SEARCH_CACHE_MAX_RECORDS) searchResultsCache.shift();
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
    const mode = $("subject_area_filter_mode").value = areaFilterMode(chosenAreaMode, builtSubject().area);
    const tol = $("areaToleranceBox");
    const range = $("subjectAreaRangeBox");
    if (tol) tol.classList.toggle("hidden", mode !== "tolerance" || priceOnly());
    if (range) range.classList.toggle("hidden", mode !== "range" || priceOnly());
    const unitRange = Boolean(builtUnit());
    $("areaToleranceLabel").textContent = "Tolerancja " + (builtSubject().area ? "pow. porównawczej" : "powierzchni");
    for (const [id, end] of [["subjectAreaMinLabel", "min."], ["subjectAreaMaxLabel", "max."]]) {
      $(id).textContent = (unitRange ? "Pow. porównawcza " : "Powierzchnia ") + end + " m²";
    }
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
        records.forEach(r => excludedTransactionKeys.add(skipKey(r)));
        map.closePopup();
        refreshFromBaseRecords({ keepView: true });
      },
      onSimilar(records) {
        const added = similarQueue.add(records.map(r => similarItem(r, JSON.stringify([r.transaction_id ?? r.id ?? "", r.local_id ?? "", r.date, r.price]), placeOf(r))));
        $("status").textContent = added ? "Dodano do rozkładu nieruchomości podobnych: " + placeOf(records[0]) + (added > 1 ? " (" + added + ")" : "") + "."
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
  // Grunt zabudowany → „Rodzaj budynku”. Nieużywane filtry są ukrywane i wracają do wartości początkowej,
  // żeby stara wartość nie wpływała po cichu na wyszukiwanie w innym module.
  function setModuleSpecificFilters(module) {
    const show = (id, on) => $(id)?.classList.toggle("hidden-control", !on);
    show("functionWrap", module === "lokale");
    show("landUseWrap", module === "grunt_niezabudowany");
    show("planUseWrap", module === "grunt_niezabudowany");
    show("buildingTypeWrap", module === "grunt_zabudowany");
    if (module !== "grunt_niezabudowany") $("land_use").value = $("plan_use").value = "";
    if (module !== "grunt_zabudowany") $("building_type").value = HOME_BUILDINGS;
    // Cenę domu dzielimy przez jego powierzchnię, więc działka nie jest tu ani filtrem, ani kryterium podobieństwa.
    const house = module === "grunt_zabudowany";
    show("areaRangeWrap", !house);
    $("subject_area").closest("label")?.classList.toggle("hidden", house);
    if (house) $("area_min").value = $("area_max").value = $("subject_area").value = "";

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
    // Grunty: jeden akt to jedna pozycja. Lokale: cena całego aktu nie udaje ceny jednego mieszkania.
    p.set("act_mode", "true");
    if ($("layer")?.value === "dzialki") {
      if (landMode === "unbuilt_land" && $("land_use")?.value) p.set("land_use", $("land_use").value);
      if (landMode === "unbuilt_land" && $("plan_use")?.value && !planGroupOf($("plan_use").value)) p.set("plan_use", $("plan_use").value);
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
      for (const id of ["subject_area", "subject_value", "subject_area_filter_mode", "subject_area_min", "subject_area_max", "area_tolerance", "price_m2_min", "price_m2_max", "w_area", "w_location"]) {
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
    const gmina = shared && location ? location.canonicalGmina ?? location.gmina : null;
    // Działki często nie mają adresu. Miasto będące całą gminą pewniej wskazuje kod niż nazwa.
    const landInCity = gmina?.terc7.at(-1) === "1" && $("layer").value === "dzialki" && !$("street").value.trim();
    if (gmina && ($("gmina_mode").checked || landInCity)) {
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
    const subjectArea = builtLand ? builtSubject().area : Number($("subject_area").value || 0);
    const byStreet = new Map();
    records.forEach(r => {
      const value = unitPriceValue(r);
      if (value == null) return;
      const st = streetOf(r);
      if (!byStreet.has(st)) byStreet.set(st, []);
      byStreet.get(st).push({ value, market: marketKind(r.market) });
    });
    function forGroup(items) {
      const group = rcnSample(items.map(({ value }) => value));
      // Udział liczymy z transakcji o znanym rynku.
      const known = items.filter(({ market }) => market !== "other");
      return {
        primary_share: known.length ? known.filter(({ market }) => market === "pierwotny").length / known.length : null,
        count: group.count, avg_price_m2: group.average, median_price_m2: group.median,
        min_price_m2: group.min, max_price_m2: group.max, notice: group.notice,
      };
    }
    const streets = [...byStreet.entries()].map(([street, items]) => ({ street, ...forGroup(items) }))
      .filter(entry => entry.avg_price_m2 != null)
      .map(entry => ({ ...entry, difference: entry.avg_price_m2 / avg - 1 }))
      .sort((a,b) => b.count - a.count);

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
    const estimated = subjectArea > 0 && avg
      ? { method: "avg_price_m2", by_avg: avg * subjectArea, low: avg * 0.8 * subjectArea, high: avg * 1.2 * subjectArea, by_median: med ? med * subjectArea : null }
      : null;
    const subjectValue = getSubjectValue();
    const referenceValue = estimated ? estimated.by_avg : null;
    const subjectDiffToEstimated = (subjectValue != null && referenceValue) ? subjectValue - referenceValue : null;
    const subjectDiffToEstimatedPct = (subjectDiffToEstimated != null && referenceValue) ? subjectDiffToEstimated / referenceValue * 100 : null;

    const areas = records.map(r => asFiniteNumber(builtLand ? landArea(r) : r.layer === "lokale" ? r.area : r.rate_area)).filter(v => v != null && v > 0);
    const areaExtrema = sample.count >= 3 ? rateExtrema(areas) : { min: null, max: null };
    const unitAreas = records.map(r => asFiniteNumber(r.rate_area)).filter(v => v > 0);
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
      subject_area: subjectArea,
      avg_unit_area: sample.count >= 3 && unitAreas.length ? unitAreas.reduce((a,b)=>a+b,0) / unitAreas.length : null,
      streets,
      estimated,
      subject_value: subjectValue,
      avg_transaction_value: avgTransactionValue,
      min_transaction_value: transactionExtrema.min,
      max_transaction_value: transactionExtrema.max,
      subject_diff_to_avg_transaction: subjectDiffToEstimated,
      subject_diff_to_avg_transaction_pct: subjectDiffToEstimatedPct,
      trend,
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

  // Dane domu jeszcze się pobierają albo usługa nie odpowiedziała. Ustalony brak danych już tu nie należy.
  const awaitsFloors = row => ["floors_unknown", "house_unknown"].includes(row.rate_reason) && !floorsQueue.found.has(transactionKey(row));

  function applySubjectAreaFilter(records, unit) {
    const unitArea = builtSubject(unit).area;
    return filterByArea(records, {
      mode: areaFilterMode(chosenAreaMode, unitArea), min: $("subject_area_min")?.value, max: $("subject_area_max")?.value,
      tolerance: $("area_tolerance")?.value, subjectArea: $("subject_area")?.value, unit, unitArea, awaiting: awaitsFloors,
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


  // Wszystkie transakcje z okresu i obszaru. Kondygnacje uzupełniamy dla nich wszystkich,
  // bo dopiero po ich poznaniu wiadomo, czy dom mieści się w filtrach „Znajdź podobne”.
  function candidateRecords(unit) {
    // Próg skrajnych cen liczy się dla wybranego okresu, więc zawężenie dat daje to samo, co nowe wyszukiwanie.
    const dated = applyDateFilter(withBuiltUnit(analysedRecords(unit), unit));
    const trimmed = new URLSearchParams(resultQuery).get("exclude_outliers") === "true" ? withoutOutliers(dated) : dated;
    return reviewRcnRows(withPlotFacts(applyPolygonFilter(applyRadiusFilter(trimmed))), activeModuleFromInputs());
  }

  function similarRecords(records, unit) {
    if (!similarMode || unit === "none") return records;
    const matches = applySubjectAreaFilter(records, unit);
    const min = asFiniteNumber($("price_m2_min")?.value);
    const max = asFiniteNumber($("price_m2_max")?.value);
    if (min == null && max == null) return matches;
    return matches.filter((record) => {
      const rate = unitPriceValue(record);
      return awaitsFloors(record) || rate != null && (min == null || rate >= min) && (max == null || rate <= max);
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
    for (const key of ["subject_area", "subject_value", "w_area", "w_location"]) {
      const value = $(key)?.value.trim();
      if (value) applied.set(key, value);
      else applied.delete(key);
    }
    if (planGroup) applied.set("plan_group", planGroup);
    return applied.toString();
  }


  function reviewedRecords(unit, candidates = candidateRecords(unit)) {
    const rows = similarRecords(planGroup ? candidates.filter(row => inPlanGroup(row, planGroup)) : candidates, unit);
    if ($("layer").value === "dzialki" && $("exclude_outliers").checked) {
      excludeExtremes(rows, row => row.comparable_rate);
    }
    return rows;
  }

  // Zmiana cen przyjęta z transakcji zostaje w raporcie z liczbą transakcji, dopóki nikt jej nie zmieni ręcznie.
  let acceptedTrend = null;

  function priceUpdate() {
    const update = readUpdate($("price_change").value, $("price_date").value || dateISO(new Date()));
    return update && { ...update, count: acceptedTrend?.percent === update.percent ? acceptedTrend.count : null };
  }

  function renderPriceUpdate() {
    const trend = priceTrend(lastAnalysis.records), button = $("priceTrendBtn");
    button.hidden = !trend || trend.percent === Number($("price_change").value);
    button.textContent = trend ? "Przyjmij " + signedPercent(trend.percent) : "";
    $("priceTrendText").textContent = trend ? trendText(trend) : lastAnalysis.records.length ? "Za mało transakcji, żeby wyliczyć zmianę cen." : "";
  }

  $("priceTrendBtn").addEventListener("click", () => {
    acceptedTrend = priceTrend(lastAnalysis.records);
    if (!acceptedTrend) return;
    $("price_change").value = String(acceptedTrend.percent);
    refreshFromBaseRecords({ keepView: true });
  });

  // Oferty z tej samej miejscowości pobieramy raz dla każdego rodzaju nieruchomości, po wyniku RCN.
  const offersClient = createOffersClient({ signal, ...(demo && { fetchImpl: createOffersDemoFetch() }) });
  const offerSamples = new Map();
  let lastStats = null;

  const comparedOffers = () => shared && lastAnalysis.active.median != null && offersTarget(location, displayedReportParams(), builtUnit());

  function offerSample() {
    const target = comparedOffers();
    if (!target) return null;
    const key = JSON.stringify(target);
    if (!offerSamples.has(key)) {
      offerSamples.set(key, {});
      loadOfferSample(key, target);
    }
    return offerSamples.get(key);
  }

  function loadOfferSample(key, target, retries = 0) {
    const sample = offerSamples.get(key);
    sample.state = "loading";
    fetchOffers(offersClient, target, signal).then(offers => ({ state: "ready", offers }), () => ({ state: "failed" })).then(loaded => {
      Object.assign(sample, loaded);
      if (loaded.state === "failed" && retries < SERVICE_RETRIES) later(() => {
        // Nowe wyszukiwanie albo zmiana filtrów robi to pytanie zbędnym.
        if (offerSamples.get(key) === sample && JSON.stringify(comparedOffers()) === key) loadOfferSample(key, target, retries + 1);
      }, SERVICE_RETRY_MS);
      if (signal.aborted || !(lastStats?.price_m2_count >= 3)) return;
      updateOffersGap(lastStats);
      renderStats(lastStats);
      saveReport();
    });
  }

  function updateOffersGap(stats) {
    const sample = offerSample();
    lastAnalysis.offers = sample?.state === "ready"
      ? offersGap(sample.offers, lastAnalysis, row => asFiniteNumber(row.rate_area ?? landArea(row))) : null;
    stats.offers = sample?.state;
  }

  function offerItems(state) {
    const gap = lastAnalysis.offers;
    if (!state) return [];
    if (!gap) return [["Oferty a transakcje", { loading: "pobieram…", failed: "oferty niedostępne", ready: "za mało ofert" }[state]]];
    return [["Oferty a transakcje (" + offerCount(gap.count) + ")", percentDifference(gap.difference), "key"],
      ["Mediana ofert / transakcji", gapMedians(gap)]];
  }

  // Porównanie parami: zaznaczone transakcje, cechy z wagami i oceny, osobno dla każdego modułu.
  const pairStates = new Map();
  let pairShape = "", pairKeys = new Set(), nextFeature = 0, saveReport = () => {};

  const newFeature = name => ({ id: String(nextFeature++), name, weight: "", subject: "", ratings: {} });

  function pairState() {
    const module = activeModuleFromInputs();
    if (!pairStates.has(module)) pairStates.set(module, { picks: [], features: PAIR_FEATURES[module].map(newFeature), low: "", high: "" });
    return pairStates.get(module);
  }

  // Zaznaczona transakcja, która wypadła z analizy, wraca do porównania razem z ocenami, gdy znów w niej będzie.
  const pairRows = () => pairState().picks.map(key => lastAnalysis.records.find(row => skipKey(row) === key)).filter(Boolean).slice(0, MAX_PAIRS);

  // Do porównania z moją działką strefa jest potrzebna także tam, gdzie rejestr podaje przeznaczenie.
  const pairZones = createFloorsQueue({ keyOf: transactionKey, signal, load: async row => zonesQueue.found.get(transactionKey(row)) ?? loadZone(row), onDone: updatePairFacts });
  const pairPlotFacts = rows => !isUnbuiltLandModule() ? []
    : plotFacts(myPlot, rows.map(row => ({ ...row, plan_zone: row.plan_zone || pairZones.found.get(transactionKey(row)) })));

  function updatePairFacts() {
    if (signal.aborted || !pairRows().length) return;
    showPairs();
    saveReport();
  }

  function updatePairKeys() {
    pairKeys = new Set(pairRows().map(skipKey));
  }

  function togglePair(key, chosen) {
    const state = pairState();
    state.picks = state.picks.filter(pick => pick !== key);
    if (chosen) state.picks.push(key);
    updatePairKeys();
    renderRows(allRows, true);
    renderPairs();
    saveReport();
  }

  const ratingSelect = (feature, field, value, label) => '<select data-feature="' + feature.id + '" data-field="' + escapeHtml(field) + '" aria-label="' + escapeHtml(label) + '">'
    + ['<option value="">ocena</option>', ...PAIR_RATINGS.map(([id, name]) => '<option value="' + id + '"' + (id === value ? " selected" : "") + ">" + name + "</option>")].join("") + "</select>";

  function renderPairs() {
    const rows = pairRows(), state = pairState();
    $("pairsPanel").classList.toggle("hidden", !rows.length);
    pairZones.set(demo || !isUnbuiltLandModule() ? [] : rows);
    const shape = rows.length ? JSON.stringify([activeModuleFromInputs(), rows.map(row => [skipKey(row), addressOf(row)]), state.features.map(({ id }) => id)]) : "";
    if (shape !== pairShape) {
      pairShape = shape;
      $("pair_low").value = state.low;
      $("pair_high").value = state.high;
      const [head, body, foot] = ["thead", "tbody", "tfoot"].map(tag => $("pairsTable").querySelector(tag));
      if (!rows.length) return showPairs(rows, state);
      head.innerHTML = "<tr><th>Cecha</th><th>Waga %</th><th>Moja nieruchomość</th>" + rows.map((row, i) => {
        const point = isValidPolandPoint(row.lat, row.lon), area = asFiniteNumber(row.rate_area ?? landArea(row));
        return "<th>" + (i + 1) + ". <b>" + escapeHtml(addressOf(row) || "brak adresu") + '</b> <button type="button" data-remove-pair="' + escapeHtml(skipKey(row)) + '" title="Usuń z porównania" aria-label="Usuń z porównania">✕</button><br>'
          + escapeHtml([row.date, area > 0 && fmtNum(area) + " m²"].filter(Boolean).join(" · "))
          + (point ? '<br><a href="' + escapeHtml(streetViewUrl({ lat: Number(row.lat), lng: Number(row.lon) })) + '" target="_blank" rel="noopener noreferrer">Street View</a>' : "") + "</th>";
      }).join("") + "</tr>";
      body.innerHTML = (!isUnbuiltLandModule() ? [] : PLOT_FACTS).map(([name], f) => '<tr class="pair-fact"><td>' + name + '</td><td></td><td data-out="fact:' + f + ':subject"></td>'
        + rows.map((_, i) => '<td data-out="fact:' + f + ":" + i + '"></td>').join("") + "</tr>").join("") + state.features.map(feature => "<tr>"
        + '<td><div class="pair-cell"><input data-feature="' + feature.id + '" data-field="name" value="' + escapeHtml(feature.name) + '" aria-label="Nazwa cechy" />'
        + '<button type="button" data-remove-feature="' + feature.id + '" title="Usuń cechę" aria-label="Usuń cechę">✕</button></div></td>'
        + '<td><input type="number" min="0" max="100" step="1" data-feature="' + feature.id + '" data-field="weight" value="' + escapeHtml(feature.weight) + '" aria-label="Waga cechy w procentach" /></td>'
        + "<td>" + ratingSelect(feature, "subject", feature.subject, "Ocena mojej nieruchomości") + "</td>"
        + rows.map((row, i) => { const key = skipKey(row); return '<td><div class="pair-cell">' + ratingSelect(feature, "rating:" + key, feature.ratings[key] ?? "", "Ocena transakcji " + (i + 1))
          + '<output data-out="' + feature.id + ":" + i + '"></output></div></td>'; }).join("") + "</tr>").join("");
      foot.innerHTML = [["rate", "Cena"], ["sum", "Suma poprawek"], ["corrected", "Cena po poprawkach"]].map(([name, label]) =>
        "<tr><td>" + label + "</td><td></td><td></td>" + rows.map((_, i) => '<td data-out="' + name + ":" + i + '"></td>').join("") + "</tr>").join("");
    }
    showPairs(rows, state);
  }

  // Podczas wpisywania zmieniają się tylko wyniki, więc pole nie traci kursora.
  function showPairs(rows = pairRows(), state = pairState()) {
    lastAnalysis.pairs = null;
    if (!rows.length) return;
    const { min, max } = lastAnalysis.active;
    const result = comparePairs({
      features: state.features, rows: rows.map(row => ({ key: skipKey(row), row, rate: row.comparable_rate })),
      low: asFiniteNumber(state.low) ?? min, high: asFiniteNumber(state.high) ?? max, whole: priceOnly(),
      area: priceOnly() ? null : isBuiltLandModule() ? builtSubject().area : asFiniteNumber($("subject_area").value),
    });
    // Puste pola biorą najniższą i najwyższą cenę z analizy.
    for (const [id, value] of [["pair_low", min], ["pair_high", max]]) $(id).placeholder = value == null ? "" : fmtNum(value, result.digits);
    const table = $("pairsTable"), out = (key, text) => { const cell = table.querySelector('[data-out="' + key + '"]'); if (cell) cell.textContent = text; };
    result.facts = pairPlotFacts(rows);
    result.facts.forEach(({ subject, values }, f) => {
      out("fact:" + f + ":subject", subject || "—");
      values.forEach((value, i) => out("fact:" + f + ":" + i, value || "—"));
    });
    for (const { id } of state.features) rows.forEach((_, i) => out(id + ":" + i, ""));
    result.items.forEach(({ rate, corrections, sum, corrected }, i) => {
      corrections.forEach((value, f) => out(result.features[f].id + ":" + i, value == null ? "" : pairCorrection(result, value)));
      out("rate:" + i, pairAmount(result, rate));
      out("sum:" + i, sum == null ? "" : pairCorrection(result, sum));
      out("corrected:" + i, corrected == null ? "" : pairAmount(result, corrected));
    });
    const own = getSubjectValue();
    $("pairResult").textContent = result.missing || pairSummary(result)
      + (own > 0 && result.value > 0 ? " Moja cena: " + percentDifference(own / result.value - 1) + "." : "");
    if (!result.missing) lastAnalysis.pairs = result;
  }

  $("pairsTable").addEventListener("input", ({ target }) => {
    const { feature: id, field } = target.dataset, feature = pairState().features.find(item => item.id === id);
    if (!feature) return;
    if (field.startsWith("rating:")) feature.ratings[field.slice(7)] = target.value;
    else feature[field] = target.value;
    showPairs();
    saveReport();
  });
  $("pairsTable").addEventListener("click", ({ target }) => {
    const { removePair, removeFeature } = target.dataset ?? {}, state = pairState();
    if (removePair) togglePair(removePair, false);
    if (!removeFeature) return;
    state.features = state.features.filter(({ id }) => id !== removeFeature);
    renderPairs();
    saveReport();
  });
  $("pairAddFeature").addEventListener("click", () => {
    pairState().features.push(newFeature(""));
    renderPairs();
    [...$("pairsTable").querySelectorAll('[data-field="name"]')].at(-1)?.focus();
  });
  for (const [id, field] of [["pair_low", "low"], ["pair_high", "high"]]) {
    $(id).addEventListener("input", () => { pairState()[field] = $(id).value; showPairs(); saveReport(); });
  }

  const withoutSkipped = rows => rows.filter(row => !excludedTransactionKeys.has(skipKey(row)));

  // Na przycisku każdej jednostki widać, ile transakcji trafi do analizy po jej wyborze.
  // Jednostki zależne od kondygnacji dostają liczbę dopiero po ich uzupełnieniu, bo wcześniej byłaby myląca.
  function renderUnitCounts(records = analysedRecords("usable")) {
    const counted = isBuiltLandModule() && records.length > 0;
    $("unitChoice").classList.toggle("hidden", !counted);
    if (!counted) return;
    for (const button of unitButtons) {
      const { unit } = button.dataset, candidates = candidateRecords(unit);
      const rows = withoutSkipped(reviewedRecords(unit, candidates));
      const awaited = ["footprint", "converted"].includes(unit) ? rowsToFill(unit, candidates)
        : unit === "usable" ? rowsToFill(unit, candidates).filter(row => row.premises_home) : [];
      const ready = !(unit === "usable" && homesLoading()) && withoutSkipped(awaited).every(row => floorsQueue.known(transactionKey(row)));
      button.querySelector("strong").textContent = ready ? fmtNum(selectRcnRates(rows).records.length, 0) : "…";
    }
  }

  const includedHomes = () => lastRecords.filter(row => row.premises_home).length;

  function refreshFromBaseRecords({ keepView = false } = {}) {
    loadHomes();
    updateAreas();
    updatePlanGroup();
    const candidates = candidateRecords(builtUnit());
    let visibleRecords = reviewedRecords(builtUnit(), candidates);
    renderedQuery = parametersForDisplayedResults();
    if (similarMode) visibleRecords = rankSimilar(visibleRecords, displayedReportParams(), location, isBuiltLandModule(), builtSubject().area);
    // Filtry cen i skrajne ceny działają na cenach z aktów, a wszystkie wyniki na cenach po aktualizacji.
    const update = priceUpdate();
    if (update) updateRates(visibleRecords, update);
    lastAnalysis = selectRcnRates(withoutSkipped(visibleRecords),
      $("includeTentative").checked);
    if (update) lastAnalysis.update = { ...update, median: rcnSample(lastAnalysis.records.map(originalRate)).median };
    lastAnalysis.purpose = purposeText();
    renderPriceUpdate();
    lastRecords = lastAnalysis.records;
    updatePairKeys();
    const stats = calcClientStats(lastRecords, lastAnalysis.active);
    stats.similar = similarValue(lastRecords);
    similarKeys = new Set(stats.similar?.rows.map(recordKey));
    loadFloors(builtUnit(), candidates);
    renderBuiltUnit();
    renderUnitCounts();
    updateOffersGap(stats);
    renderStats(stats);
    renderRows(visibleRecords, keepView);
    renderPairs();
    renderStreets(stats.streets || []);
    const showResultsWithoutRates = !lastRecords.length && lastAnalysis.rows.length > 0;
    renderMap(showResultsWithoutRates ? lastAnalysis.rows : lastRecords,
      analysisCenter || selectedPlace || getCenter(visibleRecords.length ? visibleRecords : baseRecords),
      showResultsWithoutRates, keepView);
    renderCharts(lastRecords);
    const d = lastDiagnostics || {};
    const isParquetSource = d.source_mode === "local_parquet" || d.source_mode === "r2_parquet";
    const sourceLabel = d.source_label || (isParquetSource ? "Rejestr Cen Nieruchomości – geoportal.gov.pl" : "WFS Geoportalu");
    const built = isBuiltLandModule(), whole = priceOnly();
    const filters = reportFilters();
    const subjectRateArea = built ? builtSubject().area : Number($("subject_area")?.value);
    saveReport = () => combinedReport.save(location, "rcn", transactionReport(location, displayedReportParams(), stats, {
      property: $("layer").value === "dzialki" ? landModeLabel()
        : "lokale · funkcja " + ($("function").selectedOptions?.[0]?.textContent || "wszystkie"),
      rateLabel: whole ? "Ceny całych transakcji" : currentUnitPriceLabel().replace(/^Średnia /, "Ceny transakcyjne · "),
      source: sourceLabel,
      demo,
      fallback: d.used_teryt_gmina_fallback === true,
      limited: d.wynik_ograniczony_limitem === true,
      analysis: lastAnalysis,
      extraFacts: [...(lastAnalysis.purpose ? [["Przeznaczenie działek", lastAnalysis.purpose]] : []), ...(filters ? [["Filtry", filters]] : []), ...(lastAnalysis.offers ? [["Oferty a transakcje", gapFact(lastAnalysis.offers)]] : []), ...(update ? [["Aktualizacja cen", updateText(update)],
        ["Mediana przed aktualizacją", wholeAmount(lastAnalysis.update.median, rateSuffix(lastAnalysis))]] : []), ...!built ? [] : [...(includedHomes() ? [["Domy sprzedane jako lokale", includedHomes()]] : []),
        ["Jednostka porównawcza", BUILT_UNITS[builtUnit()].label]], ...((whole || subjectRateArea > 0) && getSubjectValue() > 0
          ? [["Analizowana nieruchomość", whole ? reportNumber(getSubjectValue(), " zł") : subjectRateText(getSubjectValue(), subjectRateArea)]] : []),
          ...(built && stats.similar ? [["Wartość wg podobnych domów", similarText(stats.similar)]] : [])],
      records: lastRecords,
      describe: addressOf,
      averages: onlyUnnamed(stats.streets) ? null : { title: areas.title, column: areas.column, entries: stats.streets },
      priceTrend: reportPriceTrend(lastRecords),
      pending: dataProgress,
      subjectRate: whole ? getSubjectValue() : subjectRateArea > 0 ? getSubjectValue() / subjectRateArea : null,
      built,
      pairs: lastAnalysis.pairs && pairReport(lastAnalysis.pairs, addressOf),
    }));
    saveReport();
    const manualCount = visibleRecords.length - lastAnalysis.rows.length;
    $("status").textContent = [
      "Transakcje: " + visibleRecords.length,
      "w statystykach: " + stats.price_m2_count,
      manualCount && "pominięte: " + manualCount,
      d.wynik_ograniczony_limitem && "pobrano " + d.postep,
    ].filter(Boolean).join(" · ") + ".";
    const warning = $("rcn-scope-warning");
    warning.hidden = d.used_teryt_gmina_fallback !== true;
    warning.textContent = warning.hidden ? "" : "Wyniki obejmują całą gminę.";
  }

  function renderStats(s) {
    lastStats = s;
    if (s.price_m2_count < 3) {
      $("stats").innerHTML = "";
      return;
    }
    const est = s.estimated;
    const md = s.market_distribution || {};
    const marketText = (md.pierwotny != null || md.wtorny != null)
      ? `<div class="market-card-lines"><div>wtórny <b>${md.wtorny || 0}</b> (${fmtPct(md.wtorny_pct).replace("+", "")})</div><div>pierwotny <b>${md.pierwotny || 0}</b> (${fmtPct(md.pierwotny_pct).replace("+", "")})</div>${md.other ? `<div>nieokreślony <b>${md.other}</b> (${fmtPct((md.other / ((md.pierwotny||0)+(md.wtorny||0)+md.other))*100).replace("+", "")})</div>` : ""}</div>`
      : "—";
    const isDzialki = $("layer")?.value === "dzialki";
    const builtLand = isBuiltLandModule();
    let items;
    if (priceOnly()) {
      const compared = reference => percentDifference(s.subject_value / reference - 1);
      items = [
        ["Liczba transakcji", s.count, "key"],
        ["Mediana ceny transakcji", fmtMoney(s.median_price_m2), "key"],
        [currentUnitPriceLabel(), fmtMoney(s.avg_price_m2), "key"],
        ...(s.subject_value > 0 ? [["Moja cena a mediana", compared(s.median_price_m2), "mine"], ["Moja cena a średnia", compared(s.avg_price_m2)]] : []),
        ["Min cena", fmtMoney(s.min_price_m2)],
        ["Max cena", fmtMoney(s.max_price_m2)],
        ["Średnia pow. gruntu", fmtArea(s.avg_area)],
      ];
    } else if (builtLand) {
      items = [
        ["Liczba transakcji", s.count, "key"],
        ["Mediana ceny całej transakcji", fmtMoney(s.median_transaction_value)],
        ["Średnia cena całej transakcji", fmtMoney(s.avg_transaction_value)],
        ["Min cena/m²", fmtMoney(s.min_price_m2)],
        ["Max cena/m²", fmtMoney(s.max_price_m2)],
        ["Mediana ceny/m² " + BUILT_UNITS[builtUnit()].short, fmtMoney(s.median_price_m2), "key"],
        [currentUnitPriceLabel(), fmtMoney(s.avg_price_m2), "key"],
        ["Średnia " + BUILT_UNITS[builtUnit()].short.replace("pow. ", "pow. "), fmtArea(s.avg_unit_area)],
        ["Średnia pow. gruntu", fmtArea(s.avg_area)],
        ["Moja nieruchomość — pow. porównawcza", s.subject_area ? fmtArea(s.subject_area) : "—"],
        ["Moja nieruchomość — cena/m²", s.subject_area && s.subject_value ? fmtMoney(s.subject_value / s.subject_area) : "—"],
        ["Wartość wg średniej ceny/m²", est ? fmtMoney(est.by_avg) : "—", "mine"],
        ...(s.similar ? [
          ["Wartość wg podobnych domów (" + s.similar.count + ")", fmtMoney(s.similar.value), "mine"],
          ["Przedział wg podobnych domów", fmtMoney(s.similar.low) + " – " + fmtMoney(s.similar.high), "mine"],
          ...(s.subject_value > 0 ? [["Moja cena a podobne domy", percentDifference(s.subject_value / s.similar.value - 1), "mine"]] : []),
        ] : []),
        ["Odchylenie od średniej", s.subject_diff_to_avg_transaction != null ? `${fmtMoney(s.subject_diff_to_avg_transaction)} (${fmtPct(s.subject_diff_to_avg_transaction_pct)})` : "—"],
      ];
    } else {
      items = [
        ["Liczba transakcji", s.count, "key"],
        ["Min powierzchnia", fmtArea(s.min_area)],
        ["Max powierzchnia", fmtArea(s.max_area)],
        isDzialki ? ["Średnia powierzchnia", fmtArea(s.avg_area)] : ["Średnia powierzchnia", fmtArea(s.avg_area), "key"],
        isDzialki
          ? [`<span class="stat-help" title="Mediana jest mniej wrażliwa na skrajne ceny niż średnia — przydatna, gdy w zbiorze mieszają się np. małe działki budowlane i duże grunty rolne.">Mediana cena/m² gruntu</span>`, fmtMoney(s.median_price_m2), "key"]
          : ["Rodzaj rynku", marketText],
        ["Min cena/m²", fmtMoney(s.min_price_m2)],
        ["Max cena/m²", fmtMoney(s.max_price_m2)],
        [currentUnitPriceLabel(), fmtMoney(s.avg_price_m2), "key"],
        [`<span class="stat-help" title="Zakres to średnia cena/m² pomnożona przez powierzchnię analizowanej nieruchomości, ±20%. Dolna granica: średnia × 0,8 × powierzchnia. Górna granica: średnia × 1,2 × powierzchnia. To orientacyjny przedział, nie precyzyjna wycena.">Przedział wartości</span>`, est ? `${fmtMoney(est.low)} – ${fmtMoney(est.high)}` : "—", "mine"],
        ["Wartość wg średniej", est ? fmtMoney(est.by_avg) : "—"],
        ["Moja nieruchomość", s.subject_value ? fmtMoney(s.subject_value) : "—"],
        ["Odchylenie od średniej", s.subject_diff_to_avg_transaction != null ? `${fmtMoney(s.subject_diff_to_avg_transaction)} (${fmtPct(s.subject_diff_to_avg_transaction_pct)})` : "—"],
      ];
    }
    $("stats").innerHTML = statCards(items.concat(offerItems(s.offers)));
  }

  function statCards(items) {
    // Najważniejsze liczby są duże, pozostałe trafiają do jednego zwartego pasa.
    const card = ([label, value, key]) => `<div class="card${key === "mine" && value !== "—" ? " mine" : ""}"><div class="label">${label}</div><div class="value">${value}</div></div>`;
    const rest = items.filter(item => !item[2]);
    return items.filter(item => item[2]).map(card).join("") + (rest.length ? `<div class="card-rest">${rest.map(card).join("")}</div>` : "");
  }

  const lokalTableColumns = [
    { key: "_exclude", type: "none", label: "Pomiń" },
    { key: "date", type: "text", label: "Data" },
    { key: "address", type: "text", label: "Adres" },
    { key: "unit_number", type: "text", label: "Nr lokalu" },
    { key: "area", type: "number", label: "Pow. m²" },
    { key: "price", type: "number", label: "Cena" },
    { key: "price_m2", type: "number", label: "Cena/m²" },
    { key: "rate_note", type: "text", label: "Uwagi" },
    { key: "market", type: "text", label: "Rynek" },
    { key: "right", type: "text", label: "Prawo" },
    { key: "property_type", type: "text", label: "Rodzaj" },
    { key: "function", type: "text", label: "Funkcja" },
    { key: "rooms", type: "number", label: "Liczba izb" },
    { key: "floor", type: "number", label: "Kondygnacja" },
  ];

  const dzialkiTableColumns = [
    { key: "_exclude", type: "none", label: "Pomiń" },
    { key: "date", type: "text", label: "Data" },
    { key: "price", type: "number", label: "Cena z RCN (PLN)" },
    { key: "area", type: "number", label: "Pow. gruntu m²" },
    { key: "price_m2", type: "number", label: "Cena/m² gruntu" },
    { key: "parcel_count", type: "number", label: "Działki" },
    { key: "plot", type: "number", label: "Wymiary działki" },
    { key: "plan_use", type: "text", label: "Przeznaczenie w planie" },
    { key: "rate_note", type: "text", label: "Uwagi" },
    { key: "address", type: "text", label: "Adres / ID działki" },
    { key: "city", type: "text", label: "Miejscowość" },
    { key: "local_id", type: "text", label: "ID działki" },
    { key: "transaction_type", type: "text", label: "Rodzaj transakcji" },
    { key: "market", type: "text", label: "Rynek" },
    { key: "right", type: "text", label: "Prawo" },
    { key: "function", type: "text", label: "Sposób użytkowania" },
  ];

  // Grunt zabudowany: cena jest łączna (grunt + budynki).
  const dzialkiBuiltTableColumns = [
    { key: "_exclude", type: "none", label: "Pomiń" },
    { key: "date", type: "text", label: "Data" },
    { key: "address", type: "text", label: "Adres / ID działki" },
    { key: "price", type: "number", label: "Cena" },
    { key: "building_price_m2", type: "number", label: "Cena/m²" },
    { key: "rate_area", type: "number", label: "Pow. porównawcza m²" },
    { key: "building_area", type: "number", label: "Pow. użytkowa m²" },
    { key: "building_footprint_area", type: "number", label: "Pow. zabudowy m²" },
    { key: "building_floors", type: "number", label: "Kondygnacje" },
    { key: "area", type: "number", label: "Pow. gruntu m²" },
    { key: "building_count", type: "number", label: "Budynki" },
    { key: "building_types", type: "text", label: "Rodzaje budynków" },
    { key: "rate_note", type: "text", label: "Uwagi" },
    { key: "market", type: "text", label: "Rynek" },
    { key: "right", type: "text", label: "Prawo" },
    { key: "local_id", type: "text", label: "ID działki" },
  ];

  const streetColumns = [
    { key: "street", label: "Ulica" }, { key: "count", label: "Liczba" }, { key: "avg_price_m2", label: "Śr. cena/m²" },
    { key: "difference", label: "Różnica" }, { key: "primary_share", label: "Pierwotny" },
    { key: "median_price_m2", label: "Mediana" }, { key: "min_price_m2", label: "Min" }, { key: "max_price_m2", label: "Max" },
  ];

  const distanceOf = subjectDistance(location);

  function currentTableColumns() {
    const columns = $("layer")?.value !== "dzialki" ? lokalTableColumns
      : !isBuiltLandModule() ? dzialkiTableColumns
      // Kondygnacje decydują o obu jednostkach z powierzchni zabudowy.
      : dzialkiBuiltTableColumns.filter(({ key }) => key === "building_floors" ? ["footprint", "converted"].includes(builtUnit())
        : !priceOnly() || !["building_price_m2", "rate_area"].includes(key));
    // Po aktualizacji obok ceny użytej w analizie zostaje cena z aktu.
    const shown = !lastAnalysis.update ? columns : columns.flatMap(column => column.key === "price" && priceOnly()
      ? [column, { key: "rate_price", type: "number", label: "Cena po aktualizacji" }]
      : ["price_m2", "building_price_m2"].includes(column.key) ? [column, { key: "original_rate", type: "number", label: "Cena/m² z aktu" }] : [column]);
    return shown.toSpliced(1, 0, { key: "_pair", type: "none", label: "Porównaj" }).toSpliced(3, 0,
      ...(similarMode ? [{ key: "similarity_score", type: "number", label: "Podobieństwo" }] : []),
      ...(distanceOf ? [{ key: "subject_distance", type: "number", label: "Odległość" }] : []));
  }

  function renderTableHeader() {
    const headRow = $("resultsTable")?.querySelector("thead tr");
    if (!headRow) return;
    headRow.innerHTML = currentTableColumns().map(c => `<th>${c.label}</th>`).join("");
  }

  const buildingTypes = r => r.premises_home ? PREMISES_HOME : r.building_types;

  function tableCellValue(r, key) {
    if (key === "_exclude") {
      const rowKey = escapeHtml(skipKey(r));
      const excluded = excludedTransactionKeys.has(skipKey(r));
      return `<input type="checkbox" class="exclude-row" data-key="${rowKey}" ${excluded ? "checked" : ""} title="Pomiń tę transakcję w bieżącej analizie" />`;
    }
    if (key === "_pair") {
      const picked = pairKeys.has(skipKey(r));
      const closed = !picked && (pairKeys.size >= MAX_PAIRS || unitPriceValue(r) == null || excludedTransactionKeys.has(skipKey(r)));
      return `<input type="checkbox" class="pair-row" data-key="${escapeHtml(skipKey(r))}" ${picked ? "checked" : ""} ${closed ? "disabled" : ""} title="Dodaj do porównania parami" aria-label="Dodaj do porównania parami" />`;
    }
    if (key === "area") {
      const title = r.is_built_land && r.parcel_area_complete === false
        ? ` title="Niepełna suma powierzchni działek: ${fmtNum(r.parcel_area_partial_sum)} m²"`
        : r.layer === "dzialki" && r.area == null && r.area_raw != null
          ? ` title="Wartość pola RCN: ${fmtNum(r.area_raw, 4)}. Jednostka wymaga potwierdzenia."`
          : "";
      return `<span${title}>${fmtNum(r.area)}</span>`;
    }
    if (key === "rate_note") return unitPriceValue(r) == null ? escapeHtml(rateReason(r)) : "";
    if (key === "building_area") return fmtNum(usableArea(r));
    if (key === "building_footprint_area") return fmtNum(footprintArea(r));
    if (key === "rate_area") return fmtNum(unitPriceValue(r) == null ? null : r.rate_area);
    if (key === "building_floors") {
      if (r.premises_home) return "—";
      return `<input type="number" class="rcn-floors" min="1" step="0.5" value="${escapeHtml(r.building_floors ?? "")}" data-key="${escapeHtml(transactionKey(r))}" aria-label="Liczba kondygnacji nadziemnych" />`
        + (r.building_floors == null && isValidPolandPoint(r.lat, r.lon) ? `<a class="rcn-street-view" href="${escapeHtml(streetViewUrl({ lat: Number(r.lat), lng: Number(r.lon) }))}" target="_blank" rel="noopener noreferrer">Street View</a>` : "");
    }
    if (key === "building_price_m2" || key === "price_m2") return fmtMoney(unitPriceValue(r));
    if (key === "rate_price" || key === "original_rate") return fmtMoney(unitPriceValue(r) == null ? null : r[key]);
    if (key === "building_count" || key === "parcel_count") return escapeHtml(r[key] ?? "—");
    if (key === "building_types") return escapeHtml(buildingTypes(r) || "—");
    if (key === "plot") return escapeHtml(r.plot?.text ?? "—");
    if (key === "plan_use") return escapeHtml(planText(r) || (awaitsZone(r) ? "…" : "—"));
    if (key === "price") return fmtMoney(r[key]);
    if (key === "subject_distance") {
      const distance = distanceOf(r);
      return distance == null ? "—" : distanceText(distance);
    }
    if (key === "similarity_score") return r[key] != null ? r[key].toFixed(1).replace(".", ",") + "%" : "—";
    if (key === "address" && isValidPolandPoint(r.lat, r.lon)) {
      const address = escapeHtml(addressOf(r) || "Pokaż na mapie");
      const id = hasAddress(r) ? "" : ` title="${escapeHtml(r.local_id ?? "")}"`;
      return `<button type="button" class="rcn-show-on-map" data-rcn-show-on-map${id} aria-label="Pokaż na mapie: ${address}">${address}</button>`;
    }
    return escapeHtml(codeLabel(r[key]));
  }


  function sortRecords(records) {
    const col = currentTableColumns().find((item) => item.key === sortState.key);
    const floorsFirst = rows => missingFloorsFirst(rows, row => excludedTransactionKeys.has(skipKey(row)));
    if (!col) return floorsFirst(records);
    const sorted = [...records].sort((a, b) => {
      const sortable = (row) => {
        if (col.key === "price_m2" || col.key === "building_price_m2") return unitPriceValue(row);
        if (col.key === "address") return addressOf(row) || null;
        if (col.key === "plan_use") return planText(row) || null;
        if (col.key === "plot") return row.plot?.width ?? null;
        if (col.key === "subject_distance") return distanceOf(row);
        return col.type === "number" ? asFiniteNumber(row[col.key]) : row[col.key] || null;
      };
      const av = sortable(a), bv = sortable(b);
      if (av == null || bv == null) return Number(av == null) - Number(bv == null);
      const delta = col.type === "number" ? av - bv
        : textOrder.compare(String(av), String(bv));
      return delta * sortState.dir;
    });
    // Sortowanie według innej kolumny wybiera użytkownik, więc go nie zmieniamy.
    return col.key === "building_floors" ? floorsFirst(sorted) : sorted;
  }

  function setupTableSorting(records) {
    const columns = currentTableColumns();
    $("resultsTable").querySelectorAll("thead th").forEach((th, index) => {
      const column = columns[index];
      if (!column || column.type === "none") return;
      addSortButton(th, column, sortState, selected => {
        sortState = { key: column.key, dir: selected ? -sortState.dir : 1 };
        renderRows(records);
        $("resultsTable").querySelectorAll("thead th")[index]?.firstElementChild?.focus();
      });
    });
  }

  function addSortButton(th, column, state, onSort) {
    const button = root.ownerDocument.createElement("button");
    const selected = state.key === column.key;
    button.type = "button";
    button.className = "sort-button";
    button.textContent = column.label + (selected ? (state.dir === 1 ? " ▲" : " ▼") : "");
    th.setAttribute("aria-sort", selected ? (state.dir === 1 ? "ascending" : "descending") : "none");
    button.addEventListener("click", () => onSort(selected));
    th.replaceChildren(button);
  }

  let areas = areaGroups([]);
  const streetOf = row => areas.nameOf(row);
  const streetLabel = street => street === areas.none ? areas.noneLabel : areas.column + ": " + street;
  const precinctNames = new Map(), askedUnits = new Set();
  const searchApi = createSearchApi({ timeoutMs: 15_000, retries: 0 });

  const placeOf = row => hasAddress(row) || row.street && row.number ? recordPlace(row) : parcelLabel(row, precinctNames) || recordPlace(row);

  const addressOf = row => hasAddress(row) ? row.address : placeOf(row);

  function updateAreas() {
    const chosen = onlyStreet === null ? null : allRows.find(row => streetOf(row) === onlyStreet);
    areas = areaGroups(analysedRecords(), precinctNames);
    if (chosen) onlyStreet = streetOf(chosen);
    loadPrecinctNames();
  }

  // Nazwy obrębów podaje ULDK, jednym zapytaniem na gminę. Bez odpowiedzi zostają numery.
  async function loadPrecinctNames() {
    const precincts = [...areas.precincts, ...analysedRecords().filter(row => !hasAddress(row)).map(precinctOf)];
    const units = [...new Set(precincts.filter(Boolean).map(id => id.slice(0, 8)))].filter(unit => !askedUnits.has(unit));
    if (!units.length) return;
    units.forEach(unit => askedUnits.add(unit));
    const lists = await Promise.allSettled(units.map(unit => searchApi.regions(unit.replace("_", ""), { signal })));
    if (signal.aborted) return;
    lists.forEach(({ value }, i) => {
      if (!value) askedUnits.delete(units[i]);
      value?.forEach(({ code, name }) => precinctNames.set(code, name));
    });
    if (lists.some(({ value }) => value?.length)) showPrecinctNames();
  }

  function showPrecinctNames() {
    if (signal.aborted || !resultQuery) return;
    if (root.activeElement?.classList?.contains("rcn-floors")) { setTimeout(showPrecinctNames, 1000); return; }
    const message = $("status").textContent;
    refreshFromBaseRecords({ keepView: true });
    $("status").textContent = message;
  }


  // Wybór ulicy zawęża tabelę transakcji, przybliża mapę i dodaje linię z kropkami na wykresie cen; statystyki i raporty się nie zmieniają.
  function showStreet(street) {
    onlyStreet = street;
    tableView = null;
    renderRows(allRows);
    $("resultsTable").closest(".table-wrap").scrollTop = 0;
  }

  function pickStreet(street) {
    showStreet(street);
    fitMap();
  }

  function markStreet() {
    $("streetBtn").hidden = onlyStreet === null;
    $("streetBtn").textContent = streetLabel(onlyStreet) + " ✕";
    for (const button of $("streetsTable").querySelectorAll("[data-street]")) {
      button.setAttribute("aria-pressed", String(button.dataset.street === onlyStreet));
    }
    dimPoints();
    if (chartStreet !== onlyStreet) renderPriceChart(chartRecords);
  }

  // Po wyborze ulicy punkty bez jej transakcji są przygaszone, ale nadal można je kliknąć.
  function dimPoints() {
    for (const { layer, group } of pointLayers) {
      layer.getElement()?.classList.toggle("rcn-dimmed", onlyStreet !== null && !group.some(row => streetOf(row) === onlyStreet));
    }
  }

  // Przyciski nad tabelą zostawiają w niej tylko domy użyte do wyliczenia wartości albo pominięte transakcje.
  const TABLE_VIEWS = [["similar", "similarHousesBtn", "Podobne domy"], ["pairs", "pairsBtn", "Porównywane"], ["skipped", "skippedBtn", "Pominięte"]];

  function renderRows(records, keepPage = false) {
    refreshOffersReport();
    renderTableHeader();
    allRows = records;
    const views = {
      similar: records.filter(row => similarKeys.has(recordKey(row))),
      pairs: records.filter(row => pairKeys.has(skipKey(row))),
      skipped: records.filter(row => excludedTransactionKeys.has(skipKey(row))),
    };
    if (!views[tableView]?.length) tableView = null;
    for (const [view, id, label] of TABLE_VIEWS) {
      $(id).hidden = !views[view].length;
      $(id).textContent = tableView === view ? "Pokaż wszystkie" : label + ": " + fmtNum(views[view].length, 0);
    }
    const ofStreet = records.filter(row => streetOf(row) === onlyStreet);
    if (!ofStreet.length) onlyStreet = null;
    markStreet();
    tableRecords = sortRecords(tableView ? views[tableView] : onlyStreet === null ? records : ofStreet);
    setupTableSorting(records);
    showTablePage(keepPage ? tableStart : 0);
  }

  function showTablePage(start) {
    tableStart = start < tableRecords.length ? start : 0;
    const body = $("resultsTable").querySelector("tbody");
    const displayRecords = tableRecords.slice(tableStart, tableStart + TABLE_PAGE);
    const cols = currentTableColumns();
    $("tablePages").hidden = tableRecords.length <= TABLE_PAGE;
    $("rowsRange").textContent = fmtNum(tableStart + 1, 0) + "–" + fmtNum(tableStart + displayRecords.length, 0)
      + " z " + fmtNum(tableRecords.length, 0);
    $("prevRows").disabled = tableStart === 0;
    $("nextRows").disabled = tableStart + TABLE_PAGE >= tableRecords.length;

    body.innerHTML = displayRecords.map((r, idx) => {
      const key = recordKey(r);
      const excluded = excludedTransactionKeys.has(skipKey(r));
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
    body.querySelectorAll("input.pair-row").forEach(input => input.addEventListener("click", event => {
      event.stopPropagation();
      togglePair(input.dataset.key, input.checked);
    }));
    body.querySelectorAll("a.rcn-street-view").forEach(link => link.addEventListener("click", event => event.stopPropagation()));
    body.querySelectorAll("input.rcn-floors").forEach(input => {
      input.addEventListener("click", event => event.stopPropagation());
      input.addEventListener("change", () => {
        if (Number(input.value) > 0) manualFloors.set(input.dataset.key, Number(input.value));
        else manualFloors.delete(input.dataset.key);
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
    const built = r.is_built_land, land = r.layer === "dzialki", value = shownRate(r);
    if (compact) return "<b>" + fmtMoney(r.price) + (value == null ? "" : " · " + fmtMoney(value) + "/m²") + "</b>"
      + (r.original_rate ? "<br>" + (value == null ? "Po aktualizacji: " + fmtMoney(r.rate_price) : "Z aktu: " + fmtMoney(r.original_rate) + "/m²") : "") + "<br>"
      + escapeHtml([r.date, r.unit_number && "lok. " + r.unit_number, asFiniteNumber(r.area) != null && fmtNum(r.area) + " m²",
        r.floor && "kond. " + r.floor, codeLabel(r.market)].filter(Boolean).join(" · "));
    return [
      ["Data", r.date],
      ["Nr lokalu", r.unit_number],
      ["Kondygnacja", r.floor],
      [land ? "Pow. gruntu" : "Pow. użytkowa", asFiniteNumber(r.area) == null ? "" : fmtNum(r.area) + " m²"],
      ["Działki", land && r.parcel_count > 1 ? r.parcel_count : ""],
      [r.parcel_count > 1 ? "Wymiary działek" : "Wymiary działki", r.plot?.text],
      ["Przeznaczenie", planLabel(r.plan_use)],
      ["Strefa planu ogólnego", zoneLabel(r.plan_zone)],
      ["Cena", fmtMoney(r.price)],
      ["Cena po aktualizacji", r.original_rate && value == null ? fmtMoney(r.rate_price) : ""],
      ["Cena/m²", value == null ? "" : fmtMoney(value)],
      ["Cena/m² z aktu", r.original_rate && value != null ? fmtMoney(r.original_rate) : ""],
      ["Rynek", codeLabel(r.market)],
      ["Budynki", built ? [r.building_count, buildingTypes(r)].filter(Boolean).join(" · ") : ""],
    ].filter(([, text]) => text != null && text !== "").map(([label, text]) => escapeHtml(label) + ": <b>" + escapeHtml(text) + "</b>")
      .concat(built ? builtLandAreaDetails(r) : []).join("<br>");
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
    title.textContent = placeOf(first) + (records.length > 1 ? " · transakcje: " + records.length : "");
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

  // Tabela pokazuje tylko ulice albo obręby, dla których da się policzyć średnią. Samo „brak ulicy” powtarzałoby statystyki.
  const onlyUnnamed = streets => streets.every(({ street }) => street === areas.none);

  function renderStreets(streets) {
    $("streetsPanel").classList.toggle("hidden", onlyUnnamed(streets));
    $("streetsTitle").textContent = areas.title;
    const { key, dir } = streetSort;
    const sorted = [...streets].sort((a, b) => key === "street" ? dir * textOrder.compare(a.street, b.street)
      : Number(a[key] == null) - Number(b[key] == null) || dir * (a[key] - b[key]));
    // Pierwsze kliknięcie: ulice od A, liczby od największej.
    $("streetsTable").querySelectorAll("thead th").forEach((th, index) => {
      const column = !index ? { ...streetColumns[0], label: areas.column }
        : priceOnly() ? { ...streetColumns[index], label: streetColumns[index].label.replace("/m²", "") } : streetColumns[index];
      addSortButton(th, column, streetSort, selected => {
        streetSort = { key: column.key, dir: selected ? -streetSort.dir : column.key === "street" ? 1 : -1 };
        renderStreets(streets);
        $("streetsTable").closest(".table-wrap").scrollTop = 0;
        th.firstElementChild.focus();
      });
    });
    const body = $("streetsTable").querySelector("tbody");
    body.innerHTML = sorted.map(r => `
      <tr><td><button type="button" class="street-button" data-street="${escapeHtml(r.street)}" title="${areas.hint}">${escapeHtml(r.street)}</button></td><td>${escapeHtml(r.count)}</td><td>${fmtMoney(r.avg_price_m2)}</td><td>${percentDifference(r.difference)}</td><td>${r.primary_share == null ? "—" : Math.round(r.primary_share * 100) + "%"}</td><td>${fmtMoney(r.median_price_m2)}</td><td>${fmtMoney(r.min_price_m2)}</td><td>${fmtMoney(r.max_price_m2)}</td></tr>`).join("");
    body.querySelectorAll("[data-street]").forEach(button => button.addEventListener("click", () => {
      const { street } = button.dataset;
      pickStreet(street === onlyStreet ? null : street);
      if (onlyStreet !== null) $("resultsTable").closest(".panel").scrollIntoView({ block: "nearest" });
    }));
    markStreet();
  }

  function priceColor(value, min, max) {
    if (!Number.isFinite(value)) return "#677681";
    if (min == null || max == null || max === min) return "#1557ff";
    const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
    // niebieski -> morski -> żółty -> pomarańczowy -> czerwony
    const stops = [
      [0.00, [21, 87, 255]],
      [0.25, [20, 163, 184]],
      [0.50, [242, 194, 48]],
      [0.75, [245, 130, 32]],
      [1.00, [224, 50, 60]],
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
    const legendTitle = currentUnitPriceLabel().replace(/^Średnia /, "");
    let html = buckets ? `<div class="legend-title">${legendTitle}</div>` : "";
    for (let i = 0; i < buckets; i++) {
      const lo = min + (max - min) * i / buckets;
      const hi = min + (max - min) * (i + 1) / buckets;
      const color = priceColor((lo + hi) / 2, min, max);
      const label = lo === hi ? fmtMoney(lo) : `${fmtNum(lo, 0)}–${fmtNum(hi, 0)} zł`;
      html += `<div class="legend-row"><span class="legend-swatch" style="background:${color}"></span><span>${label}</span></div>`;
    }
    if (hasUnpriced) html += '<div class="legend-row"><span class="legend-swatch" style="background:#677681"></span>Poza statystykami</div>';
    el.innerHTML = html;
  }

  // Podświetlenie zostaje do wskazania kolejnej transakcji.
  function selectRows(records) {
    selectedKeys = new Set(records.map(recordKey));
    const findIndex = () => tableRecords.findIndex(record => selectedKeys.has(recordKey(record)));
    let index = findIndex();
    if (index < 0 && (tableView || onlyStreet !== null)) {
      // Punkt wskazany na mapie jest poza zawężoną listą, więc wracamy do pełnej listy.
      showStreet(null);
      index = findIndex();
    }
    if (index >= 0 && (index < tableStart || index >= tableStart + TABLE_PAGE)) showTablePage(index - index % TABLE_PAGE);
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

  // Pokazuje wszystkie narysowane trafienia, a po wyborze ulicy tylko jej transakcje.
  function fitMap() {
    const hits = onlyStreet === null ? mapHits : mapHits.filter(r => streetOf(r) === onlyStreet);
    if (hits.length) fitMapToHits(L.latLngBounds(hits.map(r => [r.lat, r.lon])));
  }

  function renderMap(records, centerForCircle = null, showResultsWithoutRates = false, keepView = false) {
    if (!markersLayer || !radiusLayer) return;
    try { if (map) map.invalidateSize(true); } catch (e) {}
    markersLayer.clearLayers();
    radiusLayer.clearLayers();
    if (analysisMarkerLayer) analysisMarkerLayer.clearLayers();
    const pts = records.filter(r => isValidPolandPoint(r.lat, r.lon)).map(r => ({...r, lat: Number(r.lat), lon: Number(r.lon),
      price_m2: unitPriceValue(r), price: asFiniteNumber(r.price), area: asFiniteNumber(r.area)}));
    // Limit dotyczy punktów, więc w pokazanym miejscu nie brakuje żadnej transakcji.
    const groups = groupByPoint(pts), shownGroups = groups.slice(0, 1500), visible = shownGroups.flat();
    mapHits = visible;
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
    pointLayers = [];
    const bindPoint = (layer, group, html) => {
      pointLayers.push({ layer, group });
      layer.on("mouseover", (e) => { markerClickInProgress = true; showTooltip(e, html); });
      layer.on("mousemove", moveTooltip);
      layer.on("mouseout", () => { markerClickInProgress = false; hideTooltip(); });
      layer.on("click", (e) => { markerClickInProgress = false; L.DomEvent.stopPropagation(e); hideTooltip(); selectRows(group); openPointPopup(group); });
      layer.on("contextmenu", (e) => { L.DomEvent.stopPropagation(e); hideTooltip(); selectRows(group); pointMenu.open(group, e.originalEvent ?? e, map.getContainer()); });
    };
    shownGroups.forEach(group => {
      const [r] = group, many = group.length > 1;
      const rates = group.map(item => item.price_m2).filter(Number.isFinite), range = rateExtrema(rates);
      const html = "<b>" + escapeHtml(placeOf(r) || "—") + "</b><br>" + (many
        ? "Transakcje: <b>" + group.length + "</b>" + (rates.length ? (priceOnly() ? "<br>Cena: <b>" : "<br>Cena/m²: <b>") + fmtMoney(range.min) + (range.max > range.min ? " – " + fmtMoney(range.max) : "") + "</b>" : "")
        : recordDetails(r));
      const color = many ? "#334155" : priceColor(r.price_m2, min, max);
      const shapes = group.filter(item => /Polygon$/.test(item.geometry?.type) && item.geometry.coordinates?.length);
      for (const item of many ? shapes.slice(0, 1) : shapes) {
        const { type, coordinates } = item.geometry;
        const latlngs = (type === "Polygon" ? [coordinates] : coordinates).map(rings => rings.map(ring => ring.map(pt => [pt[1], pt[0]])));
        bindPoint(L.polygon(latlngs, { color, fillColor: color, fillOpacity: many ? 0.12 : 0.28, weight: 2 }).addTo(markersLayer), group, html);
      }
      if (many) {
        const icon = L.divIcon({ className: "rcn-multi-point", iconSize: [26, 26], iconAnchor: [13, 13],
          html: '<span style="background:' + pointColors(group.map(item => item.price_m2), value => priceColor(value, min, max)) + '"><b>' + group.length + "</b></span>" });
        bindPoint(L.marker([r.lat, r.lon], { icon, alt: placeOf(r) + ", transakcje: " + group.length }).addTo(markersLayer), group, html);
      } else if (!shapes.length) {
        bindPoint(L.circleMarker([r.lat, r.lon], { radius: 6, color, fillColor: color, fillOpacity: 0.78, weight: 1.5 }).addTo(markersLayer), group, html);
      }
    });

    dimPoints();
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
        if (!keepView) fitMap();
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

  function priceChartData(records, street = null) {
    const built = isBuiltLandModule(), land = $("layer").value === "dzialki", whole = priceOnly();
    const counted = records.filter(record => record.rate_class !== "excluded");
    // Bez wybranego rodzaju budynku garaże zniekształcałyby ceny domów.
    const homes = built && !new URLSearchParams(resultQuery).get("building_type") ? homesOnly(counted) : null;
    const range = new URLSearchParams(renderedQuery);
    const series = priceSeries(homes ?? counted, {
      // Wykres pokazuje, jak zmieniały się ceny, więc zostaje przy cenach z aktów.
      value: record => unitPriceValue(record) == null ? null : originalRate(record), land, average: !whole, dateFrom: range.get("date_from") ?? "", dateTo: range.get("date_to") ?? "",
      picked: street === null ? null : { label: streetLabel(street), test: record => streetOf(record) === street },
    });
    const unit = whole ? "zł" : "zł/m²";
    return { built, land, homes: Boolean(homes), series, unit,
      config: priceChartConfig(series, { money: fmtMoney, number: value => fmtNum(value, 0), unit, average: !whole }) };
  }

  // Obraz wykresu powstaje dopiero przy pobieraniu raportu.
  function reportPriceTrend(records) {
    const { homes, series, unit, config } = priceChartData(records);
    if (!hasPrices(series)) return null;
    const { caption, trend } = priceChartText(series, { unit, homes, updated: Boolean(lastAnalysis.update) });
    return { title: caption, text: trend, image: () => chartImage(Chart, config, root.ownerDocument) };
  }

  function renderPriceChart(records) {
    const { built, land, homes, config } = priceChartData(records, onlyStreet);
    chartRecords = records;
    chartStreet = onlyStreet;
    $("priceChartTitle").textContent = (priceOnly() ? "Mediana ceny transakcji w czasie" : land && !built ? "Dynamika cen gruntu za m² w czasie" : "Dynamika cen/m² w czasie")
      + (homes ? " — budynki mieszkalne" : "") + (lastAnalysis.update ? " — ceny z aktów" : "");
    if (priceChart) priceChart.destroy();
    priceChart = new Chart($("priceChart"), config);
  }

  function renderCharts(records) {
    renderPriceChart(records);
    const land = $("layer").value === "dzialki" && !isBuiltLandModule();
    $("histChartTitle").textContent = priceOnly() ? "Histogram cen transakcji" : land ? "Histogram ceny gruntu za m²" : "Histogram ceny/m²";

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
      data: { labels: buckets.map(b => b.label), datasets: [{ label: "Liczba transakcji", data: buckets.map(b => b.count), backgroundColor: "#1557ff", borderRadius: 4 }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { title: { display: true, text: priceOnly() ? "Przedział ceny (zł)" : "Przedział ceny (zł/m²)" }, ticks: { maxRotation: 45, minRotation: 45 } },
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
  let currentFill = null;
  let waitTimer = null;
  let fillProgress = "";

  function setSearchWaiting(waiting) {
    const wait = $("rcn-wait");
    cancelLater(waitTimer);
    wait.hidden = !waiting;
    $("searchBtn").disabled = waiting;
    $("similarBtn").disabled = waiting;
    $("exportBtn").disabled = $("pdfBtn").disabled = waiting || exporting;
    $("stopFillBtn").hidden = true;
    fillProgress = "";
    if (!waiting) return;
    const started = Date.now();
    const tick = () => {
      wait.textContent = (fillProgress || "Oczekiwanie na dane RCN") + " — " + Math.floor((Date.now() - started) / 1000) + " s";
      waitTimer = later(tick, 1000);
    };
    tick();
  }

  function stopSearch() {
    currentSearch?.abort();
    currentSearch = null;
    setSearchWaiting(false);
  }

  // Przy przeciążeniu lub awarii serwer oddaje stronę HTML zamiast danych.
  const unreadable = ({ ok, status }) => ok ? "Serwer zwrócił nieczytelną odpowiedź." : "Usługa RCN zwróciła HTTP " + status + ". Spróbuj ponownie.";

  async function requestPage(query, pageSignal) {
    const res = await fetch(`/api/search?${query}`, { signal: pageSignal });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error(unreadable(res)); }
    if (!res.ok) throw new Error(formatApiError(data?.detail));
    if (!Array.isArray(data?.records)) throw new Error("W odpowiedzi zabrakło listy transakcji.");
    return data;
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
    const request = new AbortController(), fill = new AbortController();
    currentSearch = request;
    currentFill = fill;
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
      resultQuery = renderedQuery = "";
      $("rcn-scope-warning").hidden = true;
      renderRows([]);
      renderUnitCounts([]);
      loadFloors("", []);
      floorsQueue.retry();
      zonesQueue.retry();
      pairZones.retry();
      homes.request?.abort();
      homes = NO_HOMES;
      cancelLater(homesTimer);
      homesTimer = null;
      homesRetries = 0;
      renderMap([]);
      renderStats({ count: 0, price_m2_count: 0, price_m2_quality_counts: {}, market_distribution: {} });
      // Nieudane pobranie ofert ponawiamy przy następnym wyszukiwaniu.
      for (const [key, { state }] of offerSamples) if (state === "failed") offerSamples.delete(key);
      const requestedParams = params();
      const activeCity = $("city").value.trim();
      const activeStreet = new URLSearchParams(requestedParams).get("street");
      const activeModule = $("layer").value === "dzialki" ? landModeLabel() : "lokale";
      const activeTeryt = $("teryt")?.value || "";
      $("status").textContent = `Odświeżam dane RCN — moduł: ${activeModule}${activeCity ? ", miasto: " + activeCity : ""}${activeStreet ? ", ulica/obręb: " + activeStreet : ""}${activeTeryt ? ", TERYT: " + activeTeryt : ""}...`;
      const requestedQuery = queryExcludingDate();
      const module = activeModuleFromInputs();
      const original = new URLSearchParams(requestedParams);
      const pageSignal = AbortSignal.any([request.signal, fill.signal]);
      let collected = [], started = false, filtersChanged = false;
      const current = () => !signal.aborted && request === currentSearch;
      function showCollected(state, final) {
        const before = collected.length;
        const after = original.get("exclude_outliers") === "true" ? withoutOutliers(collected).length : before;
        baseRecords = collected;
        resultQuery = requestedParams;
        saveSubjectType(location, subjectOfferType());
        lastDiagnostics = {
          ...state.first.diagnostics,
          wynik_ograniczony_limitem: !state.complete,
          postep: state.progress,
          audit_stages: [
            ...state.stages.filter(({ stage }) => stage !== "IQR skrajnych cen"),
            { stage: "Skrajne ceny", before, after, removed: before - after },
          ],
        };
        lastFetchDateFrom = state.coveredFrom;
        lastFetchDateTo = original.get("date_to") || "";
        lastFetchQuery = requestedQuery;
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
        pruneSearchResultsCache();
        if (searchResultsCache.length > SEARCH_CACHE_MAX_ENTRIES) searchResultsCache.shift();
        // Po dobraniu starszych danych mapa zostaje tam, gdzie jest.
        refreshFromBaseRecords({ keepView: final && started });
      }
      const result = await collectAreas(query => requestPage(query, pageSignal), serviceQueries(requestedParams), (records, state, done) => {
        if (!current() || filtersChanged) return;
        if (!started && requestedQuery !== queryExcludingDate()) {
          filtersChanged = true;
          fill.abort();
          return;
        }
        collected = collected.concat(prepareRcnRecords(records, module));
        if (!done) {
          $("stopFillBtn").hidden = false;
          fillProgress = (state.partial ? "Pobieram dane: " : "Dobieram starsze transakcje: ") + state.progress;
        }
        if (!started && !done && !state.partial) {
          showCollected(state, false);
          started = true;
        }
      });
      if (!current()) return;
      if (filtersChanged) {
        $("status").textContent = "Filtry zmieniły się podczas pobierania. Kliknij „Szukaj”, aby pobrać właściwe dane.";
        return;
      }
      showCollected(result, true);
      if (result.error && !fill.signal.aborted) {
        $("status").textContent += " Nie udało się pobrać reszty transakcji. Kliknij „Szukaj”, aby ponowić.";
      }
      const data = result.first;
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
        currentFill = null;
        setSearchWaiting(false);
      }
    }
  }

  function clearFilters() {
    clearTypedSubject();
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
    manualFloors.clear();
    subjectAsked = false;
    $("built_unit").value = "none";
    $("building_type").value = HOME_BUILDINGS;
    if ($("teryt")) $("teryt").value = "";
    $("right").value = "";
    $("market").value = "";
    chosenAreaMode = null;
    if ($("subject_area_min")) $("subject_area_min").value = "";
    if ($("subject_area_max")) $("subject_area_max").value = "";
    $("area_tolerance").value = "20";
    $("w_area").value = "60";
    $("w_location").value = "40";
    updateSubjectAreaFilterMode();
    $("radius_m").value = "800";
    initDaySlider();
    acceptedTrend = null;
    pairStates.clear();
    pairShape = "";
    updateRadiusLabel();
    $("mapLegend").innerHTML = "";
    setAreaMode("none");
    baseRecords = [];
    lastRecords = [];
    excludedTransactionKeys.clear();
    lastDiagnostics = null;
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
  $("stopFillBtn").addEventListener("click", () => currentFill?.abort());
  for (const [id, step] of [["prevRows", -TABLE_PAGE], ["nextRows", TABLE_PAGE]]) {
    $(id).addEventListener("click", () => {
      showTablePage(tableStart + step);
      $("resultsTable").closest(".table-wrap").scrollTop = 0;
    });
  }
  for (const [view, id] of TABLE_VIEWS) {
    $(id).addEventListener("click", () => {
      const hadStreet = onlyStreet !== null;
      tableView = tableView === view ? null : view;
      onlyStreet = null;
      renderRows(allRows);
      $("resultsTable").closest(".table-wrap").scrollTop = 0;
      if (hadStreet) fitMap();
    });
  }
  $("streetBtn").addEventListener("click", () => pickStreet(null));
  $("includeTentative").addEventListener("change", () => {
    tentativeRatesByMode[activeModuleFromInputs()] = $("includeTentative").checked;
    refreshCalculatedOnly();
  });
  $("exportBtn").addEventListener("click", () => exportFile("Plik XLSX", "Błąd eksportu XLSX", createWorkbook));
  $("pdfBtn").addEventListener("click", () => exportFile("Raport Word", "Błąd raportu Word", createWordReport));

  // Bez uzupełnionych danych plik objąłby tylko część domów. Strefy są kolumną XLSX, a w raporcie Word liczą się tylko przy filtrze.
  async function dataReady(name, zones) {
    const source = baseRecords;
    const work = !zones ? { get running() { return homesLoading() || floorsQueue.running && !neededKnown(); }, get stopped() { return !homesLoading() && floorsQueue.stopped; } } : zonesQueue;
    const waited = await waitForFloors(work, {
      needed: () => zones ? zoneRows.length > 0 : homesLoading() || neededRows.length > 0,
      isCurrent: () => !signal.aborted && baseRecords === source,
      onWait: () => { $("status").textContent = name + " powstanie po uzupełnieniu " + (zones ? "stref planu ogólnego." : "danych domów."); },
    });
    if (waited) refreshFromBaseRecords({ keepView: true });
    return waited !== null;
  }

  function setExporting(value) {
    exporting = value;
    $("exportBtn").disabled = $("pdfBtn").disabled = exporting || Boolean(currentSearch);
    refreshOffersReport();
  }

  async function exportFile(name, failure, create) {
    if (exporting || signal.aborted) return;
    setExporting(true);
    try {
      if (await dataReady(name, zoneRows.length > 0 && (create === createWorkbook || Boolean(planGroup)))) await create();
    } catch (err) {
      if (!signal.aborted) $("status").textContent = failure + ": " + (err?.message || err);
    } finally {
      if (signal.aborted) exporting = false;
      else setExporting(false);
    }
  }

  async function createWorkbook() {
    const analysis = lastAnalysis;
    if (!analysis.rows.length) {
      $("status").textContent = "Brak rekordów do eksportu XLSX.";
      return;
    }
    const streets = calcClientStats(analysis.records, analysis.active).streets;
    const stages = lastDiagnostics?.audit_stages ?? [];
    $("status").textContent = "Przygotowuję eksport XLSX z aktualnej analizy...";
    const xlsx = await loadXlsx(root.ownerDocument);
    signal.throwIfAborted();
    saveDownload(rcnWorkbookBlob(xlsx, rcnWorkbook(xlsx, analysis, streets, stages, areas, addressOf)), "rcn_wyniki.xlsx");
    $("status").textContent = "Wyeksportowano XLSX: " + analysis.records.length + " transakcji.";
  }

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
    include.disabled = !offers || exporting;
    if (!offers) include.checked = false;
    $("reportOffersScopeLabel").hidden = !include.checked;
    scope.disabled = !include.checked || exporting;
    if (offers) {
      const [allOption, selectedOption] = scope.options;
      allOption.textContent = "Wszystkie wyniki (" + fmtNum(offers.count, 0) + ")";
      selectedOption.textContent = "Tylko zaznaczone (" + fmtNum(selectedOffers?.count ?? 0, 0) + ")";
    }
    const report = include.checked && scope.value === "selected" ? selectedOffers : offers;
    $("reportOffersStatus").textContent = reason ?? (report
      ? "Gotowe do dołączenia · " + offerCount(report.count) + " · " + report.propertyType.toLocaleLowerCase("pl") + " · " + report.areaFilter + "."
      : "Zaznacz co najmniej jedną ofertę w module Oferty.");
    return report;
  }

  if (shared) {
    $("includeOffers").addEventListener("change", refreshOffersReport);
    $("reportOffersScope").addEventListener("change", refreshOffersReport);
  }

  function wordReportDetails(analysis, count, ranked, byUnit) {
    const subject = comparison => comparison && { ...comparison, similar: similarValue(analysis.records) };
    const { built, land, homes, series, unit, config } = priceChartData(analysis.records);
    const { caption, trend } = priceChartText(series, { unit, homes, updated: Boolean(analysis.update) });
    return {
      pairs: analysis.pairs && pairReport(analysis.pairs, addressOf), offers: analysis.offers,
      purpose: analysis.purpose, update: analysis.update, kind: built ? "built" : land ? "land" : "flats", unit: builtUnit(), count, trend, trimmed: analysis.reasons.extreme_price ?? 0, premisesHomes: includedHomes(),
      similarity: byUnit || Number(displayedReportParams().subject_area) > 0,
      ranked, byUnit, weights: ranked && similarityWeights(displayedReportParams()),
      comparison: built ? subject(compareSubject({ unit: builtUnit(), value: getSubjectValue(), unitArea: builtSubject().area,
        footprint: Number($("subject_footprint_area").value), floors: Number($("subject_floors").value),
        rates: analysis.records.map(row => row.comparable_rate), average: analysis.active.average, median: analysis.active.median })) : null,
      chart: { caption, image: chartImage(Chart, config, root.ownerDocument) },
    };
  }

  const postWord = body => fetch("/api/export_current.docx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  async function createWordReport() {
    const analysis = lastAnalysis;
    let records = wordExportRecords(analysis, isBuiltLandModule()).map(row => ({ ...row, address: (addressOf(row) || "—") + actPriceText(row) }));
    if (!analysis.rows.length) {
      $("status").textContent = "Brak rekordów do raportu Word.";
      return;
    }
    if (records.length > WORD_MAX_RECORDS) {
      $("status").textContent = "Raport Word mieści do " + fmtNum(WORD_MAX_RECORDS, 0) + " transakcji. Zawęź okres, obszar albo powierzchnię.";
      return;
    }
    if (isBuiltLandModule() && !priceOnly() && getSubjectValue() > 0 && !builtSubject().area) {
      $("status").textContent = builtSubject().multiStorey ? "Mój dom ma więcej niż jedną kondygnację, wybierz pow. zabudowy i kondygnacje."
        : "Uzupełnij dane mojej nieruchomości potrzebne do jednostki porównawczej.";
      return;
    }
    const includeOffers = shared && $("includeOffers").checked;
    const offers = refreshOffersReport();
    if (includeOffers && !offers) {
      $("status").textContent = $("reportOffersStatus").textContent;
      return;
    }
    $("status").textContent = "Przygotowuję raport Word...";
    const reportParams = displayedReportParams();
    const compact = demo || analysis.records.length < 3;
    // Przy jednostce porównawczej kolejność ustala Centrum, bo do wierszy raportu dopisuje powierzchnię porównawczą.
    const ranked = !compact && isBuiltLandModule() && !priceOnly(), unitArea = ranked && builtSubject().area || null;
    if (ranked) records = rankSimilar(records, reportParams, location, true, unitArea);
    const details = compact ? undefined : wordReportDetails(analysis, records.length, ranked ? records : undefined, Boolean(unitArea));
    const cfb = (await loadXlsx(root.ownerDocument)).CFB;
    signal.throwIfAborted();
    let blob, subject;
    if (compact) {
      blob = demoRcnWord({ records, stats: { price_m2_count: analysis.active.count }, params: reportParams, demo }, cfb, window);
    } else {
      const request = subjectLocationRequest(location, reportParams);
      const [res, scored] = await Promise.all([
        postWord({ records: request?.nearby ? withSubjectDistance(records, request.point) : records,
          params: ranked ? keepOrder(reportParams) : serviceWeights(reportParams) }),
        request && postWord(request.body).then(res => res.ok ? res.blob() : null).catch(() => null),
      ]);
      if (request) subject = { ...request, blob: scored };
      if (!res.ok) {
        const failure = await res.json().catch(() => null);
        throw new Error(failure?.detail ? formatApiError(failure.detail) : unreadable(res));
      }
      blob = await res.blob();
    }
    blob = await prepareRcnWord(blob, includeOffers ? offers : null, reportParams, cfb, window, records, { details, subject });
    signal.throwIfAborted();
    const filename = !includeOffers ? "raport_rcn.docx"
      : offers.scope === "selected" ? "raport_rcn_z_zaznaczonymi_ofertami.docx" : "raport_rcn_z_ofertami.docx";
    saveDownload(blob, filename);
    $("status").textContent = includeOffers ? "Wygenerowano raport Word z analizą ofert." : "Wygenerowano raport Word.";
  }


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
  ["street", "market", "right", "function", "land_use", "plan_use", "building_type", "land_record_mode", "exclude_outliers", "subject_area", "subject_value", "price_m2_min", "price_m2_max", "area_tolerance"].forEach(id => {
    const el = $(id);
    if (!el) return;
    const markChanged = () => {
      $("status").textContent = "Zmieniono filtr. Kliknij „Szukaj”, aby odświeżyć wynik.";
    };
    el.addEventListener("change", markChanged);
    el.addEventListener("input", markChanged);
  });

  // Lista wysyła „input” przed „change”, więc wybór trzeba zapamiętać już przy pierwszym zdarzeniu.
  for (const type of ["input", "change"]) {
    $("subject_area_filter_mode").addEventListener(type, () => { chosenAreaMode = $("subject_area_filter_mode").value; });
  }

  ["subject_area", "subject_area_filter_mode", "subject_area_min", "subject_area_max", "area_tolerance", "price_m2_min", "price_m2_max"].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", refreshSubjectAreaFilter);
    el.addEventListener("input", refreshSubjectAreaFilter);
  });

  for (const button of unitButtons) {
    button.addEventListener("click", () => {
      if (button.dataset.unit === builtUnit()) return;
      // Wpisane granice cen dotyczą poprzedniej jednostki.
      Object.assign(pairState(), { low: "", high: "" });
      pairShape = "";
      $("built_unit").value = button.dataset.unit;
      renderBuiltUnit();
      if (resultQuery) refreshFromBaseRecords({ keepView: false });
    });
  }

  ["w_area", "w_location", "subject_value", "price_change", "price_date", "premises_homes", "subject_building_area", "subject_footprint_area", "subject_floors"].forEach(id => {
    const el = $(id);
    if (!el) return;
    const recalc = () => {
      renderBuiltUnit();
      if (resultQuery) refreshFromBaseRecords({ keepView: true });
    };
    el.addEventListener("change", recalc);
    el.addEventListener("input", recalc);
  });

  // Wartość i powierzchnia mojej nieruchomości przechodzą do pustych pól Ofert dla tego samego rodzaju.
  function subjectOfferType() {
    const param = Object.fromEntries(["layer", "function", "land_record_mode", "building_type"].map(id => [id, $(id).value]));
    return offerType(param) ?? (param.layer === "lokale" && ["handlowoUslugowa", "biurowa"].includes(param.function) ? "Lokal użytkowy" : null);
  }
  function rememberSubject(fields) {
    saveSubjectType(location, subjectOfferType());
    saveTypedSubject(location, subjectOfferType(), fields);
  }
  // Oferty podają powierzchnię użytkową. Gdy jej nie wpisano, służy powierzchnia przeliczona z zabudowy i kondygnacji.
  function rememberHouseArea() {
    if (subjectOfferType() !== "dom") return;
    const area = builtSubject("usable").area ?? builtSubject("converted").area, text = area ? String(Number(area.toFixed(6))) : "";
    if (text !== (typedSubject(location, "dom").area ?? "")) saveTypedSubject(location, "dom", { area: text });
  }
  for (const [id, name] of [["subject_value", "value"], ["subject_area", "area"]]) {
    for (const event of ["input", "change"]) $(id).addEventListener(event, () => rememberSubject({ [name]: $(id).value }));
  }
  $("function").addEventListener("change", () => {
    const typed = [["value", $("subject_value").value], ["area", $("subject_area").value]].filter(([, text]) => text);
    if (typed.length) rememberSubject(Object.fromEntries(typed));
  });

  $("exclude_outliers").addEventListener("change", () => {
    if (builtUnit() && baseRecords.length) refreshFromBaseRecords({ keepView: true });
  });

  $("plan_use").addEventListener("change", () => {
    if (resultQuery && updatePlanGroup()) refreshFromBaseRecords();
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
