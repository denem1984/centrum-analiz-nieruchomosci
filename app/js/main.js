import { APP_STAGE, BACKENDS, BACKEND_IDS } from "./config.js";
import { checkBackend, getBackendStatus, subscribeBackendStatus } from "./health.js";
import { decodeContext, encodeContext, contextStore } from "./context.js";
import { combinedReport } from "./location/combined-report.js";
import { parcelReportSize, setParcelReportLocation } from "./modules/dzialki/report-ui.js";
import { propertyVerification, verificationReport } from "./location/property-verification.js";
import { similarQueue } from "./location/similar-queue.js";
import { saveOffersReport } from "./location/market-report.js";
import { MODULES, MODULE_BY_ID } from "./modules/registry.js";
import { addDashboardIcon } from "./dashboard-icons.js";

let activeModuleCleanup = null;
let retainedLocation = null;
let shownRoute = null;
const retainedModules = new Set(["rcn", "oferty", "podobne", "gminy"]);
const retainedViews = new Map();

function isLocalPreview() {
  return ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
}

function isModuleDemo(id) {
  return isLocalPreview() && new URLSearchParams(window.location.search).get(id) === "demo";
}

export const MODULE_IDS = Object.freeze(MODULES.map((module) => module.id));

export function resolveRoute(hash) {
  const fragment = String(hash ?? "").replace(/^#/, "");
  const path = fragment.split("?", 1)[0].replace(/^\/+/, "");
  return MODULE_IDS.includes(path) ? path : "start";
}

export function hashForRoute(id, encodedContext = null) {
  const route = MODULE_IDS.includes(id) ? id : "start";
  const hash = "#/" + route;
  return typeof encodedContext === "string" && encodedContext
    ? hash + "?ctx=" + encodedContext
    : hash;
}

function encodedCurrentContext() {
  const context = contextStore.get();
  if (context.kind === "nieokreslona") return null;
  return encodeContext(context).encoded;
}

// Lista raportu Analizy działki dotyczy jednej lokalizacji i nie jest nigdzie zapisywana.
function allowLocationChange(key) {
  const { parcels, snapshots } = parcelReportSize();
  if (key === encodedCurrentContext() || !(parcels || snapshots)) return true;
  return window.confirm("Zmiana lokalizacji usunie listę raportu z Analizy działki (działki: " + parcels + ", widoki mapy: " + snapshots + ").\n\n"
    + "Jeśli chcesz ją zachować, wybierz Anuluj i najpierw pobierz PDF. Czy zmienić lokalizację?");
}

export function decodeContextFromHash(hash) {
  const fragment = String(hash ?? "").replace(/^#/, "");
  const queryIndex = fragment.indexOf("?");
  if (queryIndex === -1) return { present: false, context: null, reason: null };
  const params = new URLSearchParams(fragment.slice(queryIndex + 1));
  if (!params.has("ctx")) return { present: false, context: null, reason: null };
  const decoded = decodeContext(params.get("ctx"));
  return { present: true, context: decoded.context, reason: decoded.reason };
}

export function formatLocationSummary(context) {
  if (!context || context.kind === "nieokreslona") return "Nie wybrano lokalizacji";

  const sharedName = context.version === "2" && (
    (context.parcel && "Działka " + context.parcel.id)
    || (context.kind === "obreb" && "Obręb " + context.district.name)
    || (context.street && [context.place.name + ",", context.street.name, context.street.number].filter(Boolean).join(" "))
  );
  const primary = sharedName || (context.name
    ?? context.place?.name
    ?? context.gmina?.name
    ?? (context.parcel ? "Działka " + context.parcel.id : null)
    ?? (context.point ? "Punkt " + context.point.lat + ", " + context.point.lon : "Lokalizacja"));
  const details = [];
  if (context.gmina?.name) details.push("gmina: " + context.gmina.name);
  if (context.powiat?.name) details.push("powiat: " + context.powiat.name);
  if (context.voivodeship?.name) details.push("województwo: " + context.voivodeship.name);
  return "Wybrana lokalizacja: " + [primary, ...details].join(" · ");
}

function updateLocationToolbar(context = contextStore.get()) {
  const summary = document.getElementById("location-summary");
  if (summary) summary.textContent = formatLocationSummary(context);
  const clearButton = document.getElementById("clear-location");
  if (clearButton) clearButton.disabled = context.kind === "nieokreslona";
}

function renderNavigation(activeId) {
  const nav = document.getElementById("module-nav");
  nav.replaceChildren();
  const encodedContext = encodedCurrentContext();

  for (const module of MODULES) {
    const link = document.createElement("a");
    link.className = "module-link";
    link.href = hashForRoute(module.id, encodedContext);
    link.dataset.moduleLink = module.id;
    link.textContent = module.label;
    addDashboardIcon(link, module.id);
    if (module.id === activeId) link.setAttribute("aria-current", "page");
    nav.append(link);
    // Na telefonie menu przewija się w poziomie; aktywny moduł ma być widoczny.
    if (module.id === activeId) nav.scrollLeft = Math.max(0, link.offsetLeft - 16);
  }
}

function updateNavigationLinks() {
  const encodedContext = encodedCurrentContext();
  for (const link of document.querySelectorAll("[data-module-link]")) {
    link.href = hashForRoute(link.dataset.moduleLink, encodedContext);
  }
}

function showContextLoadError(message = "") {
  const status = document.getElementById("context-load-status");
  if (status) status.textContent = message;
}

function loadContextFromHash(hash) {
  const decoded = decodeContextFromHash(hash);
  showContextLoadError();
  if (!decoded.present) {
    contextStore.clear();
    return true;
  }

  if (!decoded.context) {
    contextStore.clear();
    showContextLoadError("Nie udało się wczytać lokalizacji z adresu");
    return false;
  }
  const stored = contextStore.set(decoded.context);
  if (!stored.context) {
    showContextLoadError("Nie udało się wczytać lokalizacji z adresu");
    return false;
  }
  return true;
}

function writeContextToHash() {
  if (typeof window === "undefined") return;
  const route = resolveRoute(window.location.hash);
  const hash = hashForRoute(route, encodedCurrentContext());
  if (window.location.hash !== hash) {
    const url = window.location.pathname + window.location.search + hash;
    window.history.replaceState(null, "", url);
  }
  updateNavigationLinks();
}

function setAppContext(value) {
  const { encoded } = encodeContext(value);
  if (encoded && !allowLocationChange(encoded)) return { context: null, reason: "Lokalizacja bez zmian. Lista raportu została zachowana." };
  const result = contextStore.set(value);
  if (result.context) {
    showContextLoadError();
    writeContextToHash();
  }
  return result;
}

function textElement(tagName, text, className) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function statusLabel(state) {
  const labels = {
    idle: "Nie sprawdzono",
    waking: "Usługa się budzi",
    ready: "Dostępna",
    error: "Brak odpowiedzi",
  };
  return labels[state] ?? "Nieznany stan";
}

function updateBackendPanels(id, status) {
  for (const panel of document.querySelectorAll("[data-backend-panel]")) {
    if (panel.dataset.backendPanel !== id) continue;
    panel.dataset.state = status.state;
    const state = panel.querySelector("[data-backend-state]");
    const message = panel.querySelector("[data-backend-message]");
    const wait = panel.querySelector("[data-backend-wait]");
    const button = panel.querySelector("[data-check-backend]");
    state.textContent = statusLabel(status.state);
    message.textContent = status.message;
    wait.textContent = status.state === "waking"
      ? "Oczekiwanie: " + status.waitSeconds + " s"
      : "";
    wait.hidden = status.state !== "waking";
    button.disabled = status.state === "waking";
  }
}

function createBackendStatusPanel(id) {
  const backend = BACKENDS[id];
  const panel = document.createElement("article");
  panel.className = "backend-card";
  panel.dataset.backendPanel = id;
  panel.dataset.state = "idle";

  panel.append(textElement("h4", backend.label));
  const state = textElement("p", statusLabel("idle"), "backend-state");
  state.dataset.backendState = "";
  panel.append(state);
  const message = textElement("p", "Kontrola jeszcze się nie rozpoczęła.", "backend-message");
  message.dataset.backendMessage = "";
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");
  panel.append(message);
  const wait = textElement("p", "", "backend-wait");
  wait.dataset.backendWait = "";
  wait.hidden = true;
  panel.append(wait);

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Sprawdź ponownie";
  button.dataset.checkBackend = id;
  button.addEventListener("click", () => {
    void checkBackend(id, { force: true, onState: (status) => updateBackendPanels(id, status) });
  });
  panel.append(button);

  const cached = getBackendStatus(id);
  if (cached.state !== "idle") updateBackendPanels(id, cached);
  return panel;
}

function renderBackendCards(container) {
  const section = document.createElement("section");
  section.className = "backend-section";
  section.setAttribute("aria-labelledby", "backend-heading");
  section.append(textElement("h3", "Stan usług", ""));
  section.lastElementChild.id = "backend-heading";

  const grid = document.createElement("div");
  grid.className = "backend-grid";
  for (const id of BACKEND_IDS) grid.append(createBackendStatusPanel(id));
  section.append(grid);
  container.append(section);
}

function renderCurrentView() {
  // Przycisk Wstecz albo wklejony adres też może prowadzić do innej lokalizacji.
  const { context: requested } = decodeContextFromHash(window.location.hash);
  if (!allowLocationChange(requested && requested.kind !== "nieokreslona" ? encodeContext(requested).encoded : null)) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search
      + hashForRoute(resolveRoute(window.location.hash), encodedCurrentContext()));
  }
  if (typeof activeModuleCleanup === "function") {
    activeModuleCleanup();
    activeModuleCleanup = null;
  }
  const rawHash = window.location.hash;
  loadContextFromHash(rawHash);
  const route = resolveRoute(rawHash);
  const encodedContext = encodedCurrentContext();
  const normalizedHash = hashForRoute(route, encodedContext);
  if (rawHash !== normalizedHash) {
    const url = window.location.pathname + window.location.search + normalizedHash;
    window.history.replaceState(null, "", url);
  }

  renderNavigation(route);
  if (shownRoute && shownRoute !== route) window.scrollTo?.(0, 0);
  shownRoute = route;
  const view = document.getElementById("module-view");
  const retained = retainedViews.get(route);
  if (retained) {
    view.replaceChildren(retained.container);
    return;
  }
  view.replaceChildren();
  const savedLocation = contextStore.get();
  const startDemo = isModuleDemo("start");
  const ctx = {
    createBackendStatusPanel,
    renderBackendCards,
    getBackendStatus,
    subscribeBackendStatus,
    setContext: setAppContext,
    location: savedLocation.version === "2" ? savedLocation : null,
    sharedSearch: savedLocation.version === "2" || (savedLocation.kind === "nieokreslona" && !isModuleDemo(route)),
    startHref: hashForRoute("start", encodedContext),
    startDemo,
    rcnDemo: startDemo || isModuleDemo("rcn"),
    ofertyDemo: startDemo || isModuleDemo("oferty"),
    podobneDemo: startDemo || isModuleDemo("podobne"),
    gminyDemo: isModuleDemo("gminy"),
    localPreview: isLocalPreview(),
  };
  if (retainedModules.has(route)) {
    // Keep only the active module in the document and retain its working view in memory.
    const container = document.createElement("div");
    view.append(container);
    retainedViews.set(route, { container, cleanup: MODULE_BY_ID[route].mount(container, ctx) });
  } else {
    activeModuleCleanup = MODULE_BY_ID[route].mount(view, ctx);
  }
}

function startHealthChecks() {
  for (const id of BACKEND_IDS) {
    void checkBackend(id, { onState: (status) => updateBackendPanels(id, status) });
  }
}

function init() {
  const version = document.getElementById("app-version");
  if (version) version.textContent = "Centrum Analiz Nieruchomości · wersja " + APP_STAGE;
  propertyVerification.subscribe((location, state) => {
    if (location && (state.climate || state.energy)) combinedReport.save(location, "verification", verificationReport(state));
  });
  contextStore.subscribe((context) => {
    const key = encodedCurrentContext();
    if (key !== retainedLocation) {
      retainedLocation = key;
      for (const { cleanup } of retainedViews.values()) cleanup?.();
      retainedViews.clear();
      saveOffersReport(undefined);
      setParcelReportLocation(key);
      similarQueue.clear();
    }
    combinedReport.useLocation(context);
    propertyVerification.useLocation(context, isModuleDemo("start"));
    updateLocationToolbar(context);
    updateNavigationLinks();
  });
  updateLocationToolbar();
  document.getElementById("clear-location").addEventListener("click", () => {
    if (!allowLocationChange(null)) return;
    contextStore.clear();
    showContextLoadError();
    writeContextToHash();
    if (resolveRoute(window.location.hash) !== "start") renderCurrentView();
  });
  renderCurrentView();
  window.addEventListener("hashchange", renderCurrentView);
  window.addEventListener("beforeunload", (event) => {
    const { parcels, snapshots } = parcelReportSize();
    if (!parcels && !snapshots) return;
    event.preventDefault();
    event.returnValue = true;
  });
  if (!["start", "rcn", "oferty", "podobne", "gminy"].some(isModuleDemo)) startHealthChecks();
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  init();
}




