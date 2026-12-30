import { combinedReport, REPORT_STATES, reportComparisonRows, wholeAmount } from "../../location/combined-report.js";
import { locationLine } from "../../location/shared.js";
import { propertyVerification } from "../../location/property-verification.js";
import { completeReportParcels, parcelMapProblem, parcelReportBusy } from "../dzialki/report-ui.js";
import { downloadCombinedPdf, reportLocationDetails } from "./pdf.js";
import { addDashboardIcon } from "../../dashboard-icons.js";

const WAIT_STEP_MS = 250;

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
  const download = add(actions, "button", "Pobierz PDF", "combined-download dashboard-action");
  addDashboardIcon(download, "download");
  download.type = "button";
  download.id = "combined-download";
  const status = add(actions, "p", "", "combined-export-status");
  status.setAttribute("role", "status");
  status.id = "combined-export-status";
  const contents = add(layout, "div");
  const empty = add(contents, "section", "", "dashboard-card dashboard-empty");
  add(empty, "h3", "Brak wyników do raportu", "dashboard-section-title");
  add(empty, "p", "Wykonaj analizę w wybranym module. Jej wynik pojawi się tutaj.");
  const grid = add(contents, "div", "", "combined-grid");

  function renderTable(card, rows, headings = ["Pozycja", "Wartość"]) {
    const table = add(card, "table", "", "combined-facts");
    const heading = add(add(table, "thead"), "tr");
    for (const label of headings) add(heading, "th", label).scope = "col";
    const body = add(table, "tbody");
    for (const [label, ...values] of rows) {
      const row = add(body, "tr");
      add(row, "th", label).scope = "row";
      for (const value of values) add(row, "td", String(value));
    }
  }
  function renderChart(card, chart) {
    const figure = add(card, "figure", "", "combined-chart");
    add(figure, "figcaption", chart.title);
    for (const { label, value, display } of chart.rows) {
      const bar = add(figure, "div", "", "combined-chart-bar");
      add(bar, "span", label);
      add(bar, "strong", display);
      const scale = add(bar, "progress");
      scale.max = chart.max;
      scale.value = value;
      scale.setAttribute("aria-label", label);
      scale.setAttribute("aria-valuetext", display);
    }
  }
  // Moduł RCN pracuje dalej w tle, a po uzupełnieniu danych zapisuje nowy wynik i odświeża kartę.
  function showProgress(note, pending) {
    const progress = controller.signal.aborted ? "" : pending();
    if (!progress) return note.remove();
    note.textContent = progress;
    setTimeout(showProgress, WAIT_STEP_MS, note, pending);
  }
  function renderSection(card, section) {
    card.replaceChildren();
    card.dataset.reportSection = section.id;
    card.dataset.reportState = section.state;
    const cardHeading = add(card, "div", "", "combined-card-heading");
    addDashboardIcon(add(cardHeading, "h3", section.label, "dashboard-section-title"), section.route ?? section.id);
    add(cardHeading, "p", REPORT_STATES[section.state], "combined-result-state");
    if (section.source) add(card, "p", section.source, "combined-detail");
    if (section.pending) showProgress(add(card, "p", "", "combined-detail"), section.pending);
    if (section.facts.length) renderTable(card, section.facts);
    if (section.rows.length) {
      const rows = add(card, "ul");
      for (const row of section.rows) add(rows, "li", row);
    }
    if (section.notices.length) {
      const notes = add(card, "details");
      add(notes, "summary", "Ograniczenia danych");
      const list = add(notes, "ul");
      for (const notice of section.notices) add(list, "li", notice);
    }
    if (section.chart) renderChart(card, section.chart);
    if (section.averages) {
      add(card, "h4", section.averages.title);
      renderTable(card, section.averages.rows, section.averages.headings);
    }
    if (section.comparison) {
      const { title, mean, rate } = section.comparison;
      const rows = reportComparisonRows(section.comparison);
      renderChart(card, { title, max: Math.max(mean, rate),
        rows: rows.slice(0, 2).map(([label, value, display]) => ({ label, value, display })) });
      add(card, "p", rows[2][0] + " " + rows[2][2], "combined-detail");
    }
    if (section.pairs) {
      const { title, prices, summary } = section.pairs;
      add(card, "h4", title);
      renderTable(card, prices.rows.map(row => [row[0], row.at(-1)]), [prices.headings[0], prices.headings.at(-1)]);
      add(card, "p", summary);
    }
    if (section.offers?.length) {
      add(card, "h4", section.offersTitle ?? "Wybrane ogłoszenia");
      renderTable(card, section.offers.map(row => [row.location || row.source || "Oferta", wholeAmount(row.priceM2, " zł/m²")]));
    }
    if (section.priceTrend) add(card, "p", "Wykres cen w czasie pojawi się w PDF.", "combined-detail");
    if (section.map) add(card, "p", "Mapa adresów transakcji pojawi się w PDF.", "combined-detail");
    if (section.appendix) add(card, "p", "Pełny raport Analizy działki znajdzie się na końcu PDF.", "combined-detail");
    link(card, section.route ?? section.id, section.route ? "Otwórz weryfikację w Starcie" : "Otwórz moduł " + section.label);
  }
  const cards = new Map();
  let exporting = false;
  function render(sections, updatedId) {
    empty.hidden = sections.length > 0;
    download.disabled = exporting || !sections.length;
    let orderChanged = false;
    for (const [id, card] of cards) {
      if (sections.some(section => section.id === id)) continue;
      card.remove();
      cards.delete(id);
    }
    for (const section of sections) {
      let card = cards.get(section.id);
      if (!card) {
        card = add(grid, "section", "", "combined-card dashboard-card");
        cards.set(section.id, card);
        orderChanged = true;
      }
      if (!updatedId || updatedId === section.id) renderSection(card, section);
    }
    if (orderChanged) grid.replaceChildren(...sections.map(section => cards.get(section.id)));
  }
  render(snapshot.sections);
  const unsubscribe = combinedReport.subscribe((id) => {
    const report = combinedReport.read(ctx.location);
    if (report) render(report.sections, id);
  });
  async function dataReady() {
    while (combinedReport.pending() || parcelReportBusy()) {
      status.textContent = "Raport PDF powstanie po uzupełnieniu danych.";
      await new Promise(resolve => setTimeout(resolve, WAIT_STEP_MS));
      controller.signal.throwIfAborted();
    }
  }
  download.addEventListener("click", async () => {
    if (download.disabled) return;
    if (!combinedReport.read(ctx.location)?.sections.length) return;
    exporting = true;
    download.disabled = true;
    try {
      await dataReady();
      completeReportParcels();
      await dataReady();
      const report = combinedReport.read(ctx.location);
      status.textContent = "Przygotowywanie raportu PDF…";
      const { basemapMissing } = await downloadCombinedPdf({ ...report, unitNumber: propertyVerification.get().state?.unitNumber }, controller.signal);
      const problem = parcelMapProblem();
      status.textContent = problem ? "Raport PDF jest gotowy, ale bez ostatniego widoku mapy. " + problem
        : basemapMissing ? "Raport PDF jest gotowy, ale mapa transakcji nie ma podkładu, bo usługa map nie odpowiedziała. Aby go dodać, pobierz raport jeszcze raz."
          : "Raport PDF jest gotowy.";
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message || "Nie udało się przygotować raportu PDF.";
    } finally {
      exporting = false;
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
