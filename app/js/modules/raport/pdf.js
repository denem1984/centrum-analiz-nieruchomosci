import { locationLine } from "../../location/shared.js";
import { REPORT_STATES } from "../../location/combined-report.js";
import { loadPdfResources } from "../dzialki/report-pdf.js";

const ink = "#173641";
const accent = "#075b70";
const muted = "#496470";
const rule = "#cedde1";
const width = 178;
const x = 16;
const lineHeight = 4.5;
const bottom = 274;
const stateColors = {
  ready: ["#e4f3ec", "#155838"],
  partial: ["#fff1d9", "#795316"],
  empty: ["#e7eef0", "#354c55"],
};
const clock = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
const text = (value) => String(value).replace(/[\u0000-\u001F\u007F]/g, " ").replaceAll("–", "-");

export function reportLocationDetails({ voivodeship, powiat, gmina, place, street }) {
  return "Woj. " + voivodeship.name + " · pow. " + powiat.name + " · TERC " + gmina.terc7
    + (place ? " · SIMC " + place.simc7 : "") + (street ? " · ULIC " + street.ulic5 : "");
}

export function createCombinedPdf(JsPDF, font, report, date = new Date()) {
  if (!report.sections.length) throw new Error("Brak wyników do raportu.");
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
  function lines(value, size, maxWidth) {
    doc.setFontSize(size);
    return doc.splitTextToSize(text(value), maxWidth);
  }
  function ensureSpace(height) {
    if (y + height > bottom) newPage();
  }
  function body(value, size = 9.5, color = ink) {
    for (const line of lines(value, size, width)) {
      ensureSpace(lineHeight);
      style(size, color);
      doc.text(line, x, y + 3.6);
      y += lineHeight;
    }
  }
  function header(title, size, height) {
    doc.setFillColor("#123c4b");
    doc.rect(0, 0, 210, height, "F");
    doc.setFillColor("#13899a");
    doc.rect(0, height, 210, 1.4, "F");
    style(9, "#cce8eb");
    doc.text("Centrum Analiz Nieruchomości", x, 14);
    style(size, "#ffffff");
    doc.text(title, x, height - 7);
    y = height + 10;
  }
  function newPage() {
    doc.addPage();
    header("Raport zbiorczy", 17, 33);
  }

  function sectionHeader({ label, state, source }) {
    const heading = lines(label, 13, width - 10);
    const height = 5 + heading.length * 5.6;
    const sourceHeight = source ? lines(source, 8.5, width).length * lineHeight : 0;
    ensureSpace(height + 10 + sourceHeight + 15);
    doc.setFillColor("#e7f2f4");
    doc.rect(x, y, width, height, "F");
    doc.setFillColor(accent);
    doc.rect(x, y, 1.1, height, "F");
    style(13, accent);
    heading.forEach((line, index) => doc.text(line, x + 5, y + 7 + index * 5.6));
    y += height + 2.5;
    const [background, foreground] = stateColors[state];
    const status = REPORT_STATES[state];
    style(8.5, foreground);
    doc.setFillColor(background);
    doc.rect(x, y, doc.getTextWidth(status) + 6, 6, "F");
    doc.text(status, x + 3, y + 4.2);
    y += 7.5;
    if (source) body(source, 8.5, muted);
    y += 2;
  }

  function table(facts) {
    const labelWidth = 66;
    const padding = 3;
    const rowInset = 2.6;
    function tableHeader() {
      doc.setFillColor("#e7f2f4");
      doc.rect(x, y, width, 7, "F");
      style(9, accent);
      doc.text("Pozycja", x + padding, y + 4.8);
      doc.text("Wartość", x + labelWidth + padding, y + 4.8);
      y += 7;
    }
    const firstHeight = Math.max(
      lines(facts[0][0], 9.5, labelWidth - 2 * padding).length,
      lines(facts[0][1], 9.5, width - labelWidth - 2 * padding).length,
    ) * lineHeight + rowInset;
    ensureSpace(7 + Math.min(firstHeight, bottom - 50));
    tableHeader();
    facts.forEach(([label, value], index) => {
      const left = lines(label, 9.5, labelWidth - 2 * padding);
      const right = lines(value, 9.5, width - labelWidth - 2 * padding);
      const count = Math.max(left.length, right.length);
      const fullHeight = count * lineHeight + rowInset;
      if (y + fullHeight > bottom && fullHeight <= bottom - 50) {
        newPage();
        tableHeader();
      }
      for (let first = 0; first < count;) {
        if (y + lineHeight + rowInset > bottom) {
          newPage();
          tableHeader();
        }
        const available = Math.floor((bottom - y - rowInset + 1e-6) / lineHeight);
        const end = Math.min(count, first + available);
        const height = (end - first) * lineHeight + rowInset;
        doc.setFillColor(index % 2 ? "#f2f6f7" : "#ffffff");
        doc.rect(x, y, width, height, "F");
        style(9.5, ink);
        for (let i = first; i < end; i += 1) {
          const rowY = y + 4.6 + (i - first) * lineHeight;
          if (left[i]) doc.text(left[i], x + padding, rowY);
          if (right[i]) doc.text(right[i], x + labelWidth + padding, rowY);
        }
        y += height;
        first = end;
      }
      doc.setDrawColor(rule);
      doc.line(x, y, x + width, y);
    });
    y += 3;
  }

  function chart({ title, rows, max }) {
    const bars = rows.map(row => ({ ...row, labels: lines(row.label, 9, width - 20) }));
    const chartHeight = bars.reduce((height, bar) => height + bar.labels.length * lineHeight + 5, 6);
    ensureSpace(chartHeight <= bottom - 43 ? chartHeight : 21);
    body(title, 11, accent);
    y += 1;
    for (const { labels, value, display } of bars) {
      const height = labels.length * lineHeight + 5;
      if (y + height > bottom) {
        newPage();
        body(title, 11, accent);
        y += 1;
      }
      style(9);
      labels.forEach((line, index) => doc.text(line, x, y + 3.6 + index * lineHeight));
      doc.text(display, x + width, y + 3.6, { align: "right" });
      y += labels.length * lineHeight;
      doc.setFillColor("#dfecef");
      doc.rect(x, y, width, 2.5, "F");
      if (value > 0) {
        doc.setFillColor("#087486");
        doc.rect(x, y, width * Math.min(value / max, 1), 2.5, "F");
      }
      y += 5;
    }
  }

  header("Raport zbiorczy nieruchomości", 22, 42);
  body(locationLine(report.location), 12);
  body(reportLocationDetails(report.location), 9, muted);
  body("Sporządzono " + clock.format(date) + " · czas polski", 9, muted);
  const sections = report.sections.map(({ id }) => id);
  if (sections.includes("rcn") && sections.includes("oferty")) {
    body("Ceny transakcyjne i ofertowe dotyczą oddzielnych prób i filtrów.", 8.5, muted);
  }
  y += 3;
  for (const section of report.sections) {
    sectionHeader(section);
    if (section.facts.length) table(section.facts);
    for (const row of section.rows) body(row);
    if (section.chart) {
      y += 3;
      chart(section.chart);
    }
    y += 6;
  }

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
