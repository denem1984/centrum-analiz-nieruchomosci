import { combinedReport, REPORT_STATES } from "../../location/combined-report.js";
import { locationLine } from "../../location/shared.js";
import { downloadCombinedPdf, reportLocationDetails } from "./pdf.js";
import { addDashboardIcon } from "../../dashboard-icons.js";

function mountCombinedReport(container, ctx) {
  const document = container.ownerDocument;
  const controller = new AbortController();
  const snapshot = combinedReport.read(ctx.location);
  function add(parent, tag, value, className) {
    const item = document.createElement(tag);
    if (value) item.textContent = value;
    if (className) item.className = className;
    parent.append(item);
    return item;
  }
  function link(parent, module, label) {
    const item = add(parent, "a", label);
    item.href = (ctx.startHref ?? "#/start").replace("#/start", "#/" + module);
    return item;
  }

  const root = add(container, "section", "", "combined-report");
  root.dataset.combinedReport = "";
  const heading = add(root, "header", "", "dashboard-heading");
  add(heading, "h2", "Raport zbiorczy");
  const layout = add(root, "div", "", "dashboard-layout");
  const sidebar = add(layout, "aside", "", "dashboard-card dashboard-sidebar");
  sidebar.setAttribute("aria-labelledby", "combined-location-title");
  const title = add(sidebar, "h3", "Lokalizacja raportu", "dashboard-section-title");
  title.id = "combined-location-title";
  addDashboardIcon(title, "location");
  if (!snapshot) {
    add(sidebar, "p", "Nie wybrano lokalizacji.");
    link(sidebar, "start", "Wybierz lokalizację w Starcie");
    const empty = add(layout, "section", "", "dashboard-card dashboard-empty");
    addDashboardIcon(empty, "raport");
    add(empty, "h3", "Podsumowanie analiz", "dashboard-section-title");
    add(empty, "p", "Tutaj pojawią się wyniki modułów dla wybranej lokalizacji.");
    return;
  }

  add(sidebar, "p", locationLine(snapshot.location), "combined-place");
  add(sidebar, "p", reportLocationDetails(snapshot.location), "combined-detail");
  link(sidebar, "start", "Zmień lokalizację");
  const actions = add(sidebar, "div", "", "combined-actions");
  add(actions, "p", "Raport korzysta z analiz wykonanych w tej karcie dla bieżącej lokalizacji.", "combined-detail");
  const download = add(actions, "button", "Pobierz PDF", "combined-download dashboard-action");
  addDashboardIcon(download, "download");
  download.type = "button";
  download.id = "combined-download";
  const status = add(actions, "p", "", "combined-export-status");
  status.setAttribute("role", "status");
  status.id = "combined-export-status";
  const grid = add(layout, "div", "", "combined-grid");
  function renderSection(card, section) {
    card.replaceChildren();
    card.dataset.reportSection = section.id;
    card.dataset.reportState = section.state;
    const cardHeading = add(card, "div", "", "combined-card-heading");
    addDashboardIcon(add(cardHeading, "h3", section.label, "dashboard-section-title"), section.route ?? section.id);
    add(cardHeading, "p", REPORT_STATES[section.state], "combined-result-state");
    if (section.source) add(card, "p", section.source, "combined-detail");
    const rows = add(card, "ul");
    for (const row of section.rows) add(rows, "li", row);
    link(card, section.route ?? section.id, section.route ? "Otwórz weryfikację w Starcie" : "Otwórz moduł " + section.label);
  }
  const cards = new Map();
  for (const section of snapshot.sections) {
    const card = add(grid, "section", "", "combined-card dashboard-card");
    cards.set(section.id, card);
    renderSection(card, section);
  }
  const unsubscribe = combinedReport.subscribe((id) => {
    const section = combinedReport.read(ctx.location)?.sections.find((item) => item.id === id);
    if (section) renderSection(cards.get(id), section);
  });
  download.addEventListener("click", async () => {
    if (download.disabled) return;
    const report = combinedReport.read(ctx.location);
    if (!report) return;
    download.disabled = true;
    status.textContent = "Przygotowywanie raportu PDF…";
    try {
      await downloadCombinedPdf(report, controller.signal);
      status.textContent = "Raport PDF jest gotowy.";
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message || "Nie udało się przygotować raportu PDF.";
    } finally {
      if (!controller.signal.aborted) download.disabled = false;
    }
  });
  return () => {
    unsubscribe();
    controller.abort();
  };
}

export const combinedReportModule = Object.freeze({
  id: "raport", label: "Raport", description: "Weryfikacja nieruchomości i wyniki pięciu modułów dla wybranej lokalizacji.", backend: null, mount: mountCombinedReport,
});
