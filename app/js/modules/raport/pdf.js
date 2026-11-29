import { locationLine } from "../../location/shared.js";
import { REPORT_STATES } from "../../location/combined-report.js";
import { loadPdfResources } from "../dzialki/report-pdf.js";

const ink = "#173641";
const accent = "#075b70";
const muted = "#496470";
const rule = "#cedde1";
const width = 178;
const x = 16;
const lineHeight = 5;
const bottom = 271;
const clock = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
const text = (value) => String(value).replace(/[\u0000-\u001F\u007F]/g, " ").replaceAll("–", "-");

export function reportLocationDetails({ voivodeship, powiat, gmina, place, street }) {
  return "Woj. " + voivodeship.name + " · pow. " + powiat.name + " · TERC " + gmina.terc7
    + (place ? " · SIMC " + place.simc7 : "") + (street ? " · ULIC " + street.ulic5 : "");
}

export function createCombinedPdf(JsPDF, font, report, date = new Date()) {
  const doc = new JsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: "Raport zbiorczy - " + locationLine(report.location), author: "Centrum Analiz Nieruchomości" });
  doc.addFileToVFS("NotoSans-Regular.ttf", font);
  doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  doc.setFont("NotoSans", "normal");
  let y;

  function style(size, color = ink) {
    doc.setFontSize(size);
    doc.setTextColor(color);
  }
  function body(value, size = 9, color = ink, maxWidth = width) {
    style(size, color);
    for (const line of doc.splitTextToSize(text(value), maxWidth)) {
      if (y > bottom) {
        newPage();
        style(size, color);
      }
      doc.text(line, x, y);
      y += lineHeight;
    }
  }
  function header(title, size) {
    doc.setFillColor("#e7f2f4");
    doc.rect(0, 0, 210, 40, "F");
    style(9, accent);
    doc.text("Centrum Analiz Nieruchomości", x, 14);
    style(size);
    doc.text(title, x, 29);
    y = 51;
  }
  function newPage() {
    doc.addPage();
    header("Raport zbiorczy", 18);
  }

  header("Raport zbiorczy nieruchomości", 22);
  body(locationLine(report.location), 12);
  body(reportLocationDetails(report.location), 9, muted);
  body("Sporządzono " + clock.format(date) + " · czas polski", 9, muted);
  y += 3;
  for (const section of report.sections) {
    style(9);
    const rows = section.rows.reduce((count, row) => count + doc.splitTextToSize(text(row), width).length, 0);
    if (y + 21 + rows * lineHeight > bottom && y > 51) newPage();
    doc.setDrawColor(rule);
    doc.line(x, y - 2, 194, y - 2);
    y += 5;
    body(section.label, 14, accent);
    y += 1;
    body(REPORT_STATES[section.state] + (section.source ? " · " + section.source : ""), 8.5, muted);
    for (const row of section.rows) body(row);
    y += 4;
  }
  body("Ceny transakcyjne i ofertowe dotyczą oddzielnych prób i filtrów.", 8.5, muted);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(rule);
    doc.line(x, 281, 194, 281);
    style(8, muted);
    doc.text("Centrum Analiz Nieruchomości", x, 287);
    doc.text(i + " / " + pages, 194, 287, { align: "right" });
  }
  return doc;
}

export async function downloadCombinedPdf(report, signal) {
  const { JsPDF, font } = await loadPdfResources(signal);
  signal.throwIfAborted();
  createCombinedPdf(JsPDF, font, report).save("raport_zbiorczy_" + report.location.gmina.terc7 + ".pdf");
}
