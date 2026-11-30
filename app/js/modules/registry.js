import { mountSharedStart } from "../location/start-ui.js";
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

function mountStart(container, ctx) {
  const section = document.createElement("header");
  section.className = "dashboard-heading";
  section.setAttribute("aria-labelledby", "module-title");
  const title = document.createElement("div");
  section.append(title);
  appendText(title, "h2", "Start").id = "module-title";
  appendText(
    title,
    "p",
    "Ustal lokalizację, z której skorzystają wszystkie moduły.",
  );
  container.append(section);
  return mountSharedStart(container, ctx);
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

