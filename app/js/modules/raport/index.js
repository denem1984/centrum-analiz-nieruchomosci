import { combinedReport, REPORT_STATES } from "../../location/combined-report.js";
import { locationLine } from "../../location/shared.js";
import { downloadCombinedPdf, reportLocationDetails } from "./pdf.js";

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
  add(root, "h2", "Raport zbiorczy", "combined-title");
  if (!snapshot) {
    add(root, "p", "Wybierz lokalizację w Start, aby zebrać wyniki modułów.");
    link(root, "start", "Wybierz lokalizację");
    return;
  }

  const header = add(root, "div", "", "combined-header");
  const place = add(header, "div");
  add(place, "p", locationLine(snapshot.location), "combined-place");
  add(place, "p", reportLocationDetails(snapshot.location), "combined-detail");
  link(place, "start", "Zmień lokalizację");
  const download = add(header, "button", "Pobierz PDF", "combined-download");
  download.type = "button";
  download.id = "combined-download";
  add(root, "p", "Raport korzysta z analiz wykonanych w tej karcie dla bieżącej lokalizacji.", "combined-detail");
  const status = add(root, "p", "", "combined-export-status");
  status.setAttribute("role", "status");
  status.id = "combined-export-status";
  const grid = add(root, "div", "", "combined-grid");
  for (const section of snapshot.sections) {
    const card = add(grid, "section", "", "combined-card");
    card.dataset.reportSection = section.id;
    card.dataset.reportState = section.state;
    const heading = add(card, "div", "", "combined-card-heading");
    add(heading, "h3", section.label);
    add(heading, "p", REPORT_STATES[section.state], "combined-result-state");
    if (section.source) add(card, "p", section.source, "combined-detail");
    const rows = add(card, "ul");
    for (const row of section.rows) add(rows, "li", row);
    link(card, section.id, "Otwórz moduł " + section.label);
  }
  download.addEventListener("click", async () => {
    if (download.disabled) return;
    download.disabled = true;
    status.textContent = "Przygotowywanie raportu PDF…";
    try {
      await downloadCombinedPdf(snapshot, controller.signal);
      status.textContent = "Raport PDF jest gotowy.";
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message || "Nie udało się przygotować raportu PDF.";
    } finally {
      if (!controller.signal.aborted) download.disabled = false;
    }
  });
  return () => controller.abort();
}

export const combinedReportModule = Object.freeze({
  id: "raport", label: "Raport", description: "Wyniki pięciu modułów dla wybranej lokalizacji.", backend: null, mount: mountCombinedReport,
});
