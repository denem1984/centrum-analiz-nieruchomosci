import { mountSharedStart } from "../location/start-ui.js";
import { combinedReport, REPORT_STATES } from "../location/combined-report.js";
import { contextStore } from "../context.js";
import { addDashboardIcon } from "../dashboard-icons.js";
import { dzialkiModule } from "./dzialki/index.js";
import { rcnModule } from "./rcn/index.js";
import { offersModule } from "./oferty/index.js";
import { similarModule } from "./podobne/index.js";
import { gminyModule } from "./gminy/index.js";
import { combinedReportModule } from "./raport/index.js";
import { toolsModule } from "./narzedzia/index.js";

function appendText(parent, tagName, text) {
  const element = document.createElement(tagName);
  element.textContent = text;
  parent.append(element);
  return element;
}

// Skróty do modułów; po analizie pokazują jej najważniejszą liczbę.
function mountModuleTiles(container, ctx) {
  const list = appendText(container, "nav", "");
  list.className = "start-tiles";
  list.setAttribute("aria-label", "Moduły");
  const results = new Map();
  for (const { id, label } of MODULES) {
    if (id === "start") continue;
    const tile = appendText(list, "a", "");
    tile.className = "start-tile";
    tile.href = (ctx.startHref ?? "#/start").replace("#/start", "#/" + id);
    tile.dataset.moduleLink = id;
    appendText(tile, "strong", label);
    addDashboardIcon(tile, id);
    results.set(id, appendText(tile, "span", ""));
  }
  function refresh() {
    const sections = combinedReport.read(contextStore.get())?.sections ?? [];
    for (const [id, node] of results) {
      const section = sections.find(item => item.id === id);
      const fact = section?.facts.find(([, value]) => /^\d/.test(value));
      node.textContent = fact ? fact[0] + ": " + fact[1] : REPORT_STATES[section?.state] ?? "";
    }
  }
  refresh();
  const unsubscribe = [combinedReport.subscribe(refresh), contextStore.subscribe(refresh)];
  return () => { for (const stop of unsubscribe) stop?.(); };
}

function mountStart(container, ctx) {
  const section = document.createElement("header");
  section.className = "dashboard-heading";
  section.setAttribute("aria-labelledby", "module-title");
  const title = document.createElement("div");
  section.append(title);
  appendText(title, "h2", "Start").id = "module-title";
  container.append(section);
  const unmountStart = mountSharedStart(container, ctx);
  const unmountTiles = mountModuleTiles(container, ctx);
  return () => {
    unmountTiles();
    unmountStart?.();
  };
}

export const MODULES = Object.freeze([
  Object.freeze({
    id: "start",
    label: "Start",
    description: "Punkt wejścia do Centrum Analiz Nieruchomości.",
    backend: null,
    mount: mountStart,
  }),
  dzialkiModule,
  rcnModule,
  offersModule,
  similarModule,
  gminyModule,
  combinedReportModule,
  toolsModule,
]);

export const MODULE_BY_ID = Object.freeze(
  Object.fromEntries(MODULES.map((module) => [module.id, module])),
);

