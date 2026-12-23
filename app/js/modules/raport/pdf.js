import { locationLine, sharedSubject } from "../../location/shared.js";
import { loadPdfResources, writeParcelPdf } from "../dzialki/report-pdf.js";
import { reportComparisonRows, reportNumber } from "../../location/combined-report.js";
import { CHART_HEIGHT, CHART_WIDTH } from "../rcn/price-chart.js";
import { loadTransactionBasemap, transactionMapLayout } from "./transaction-map.js";

const ink = "#173641";
const accent = "#075b70";
const muted = "#496470";
const rule = "#cedde1";
const width = 178;
const x = 16;
const lineHeight = 4.5;
const bottom = 274;
const subjectColor = "#e0323c";
const clock = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
const text = (value) => String(value).replace(/[\u0000-\u001F\u007F]/g, " ").replaceAll("–", "-");

export function reportLocationDetails({ voivodeship, powiat, gmina, place, street }) {
  return "Woj. " + voivodeship.name + " · pow. " + powiat.name + " · TERC " + gmina.terc7
    + (place ? " · SIMC " + place.simc7 : "") + (street ? " · ULIC " + street.ulic5 : "");
}

export function createCombinedPdf(JsPDF, font, report, date = new Date(), basemap = null) {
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

  function sectionHeader({ label, source, facts = [] }) {
    const heading = lines(label, 13, width - 10);
    const height = 5 + heading.length * 5.6;
    const sourceHeight = source ? lines(source, 8.5, width).length * lineHeight : 0;
    const tableHeight = facts.length ? 7 + facts.reduce((sum, [key, value]) => sum + 2.6 + lineHeight *
      Math.max(lines(key, 9.5, 60).length, lines(value, 9.5, width - 72).length), 0) : 0;
    ensureSpace(height + 4.5 + sourceHeight + Math.max(15, Math.min(tableHeight, 100)));
    doc.setFillColor("#e7f2f4");
    doc.rect(x, y, width, height, "F");
    doc.setFillColor(accent);
    doc.rect(x, y, 1.1, height, "F");
    style(13, accent);
    heading.forEach((line, index) => doc.text(line, x + 5, y + 7 + index * 5.6));
    y += height + 2.5;
    if (source) body(source, 8.5, muted);
    y += 2;
  }

  // Pierwsza kolumna ma podaną szerokość, a pozostałe dzielą resztę po równo. Lista podaje szerokości
  // kolumn od drugiej, a pierwsza dostaje resztę.
  function table(facts, headings = ["Pozycja", "Wartość"], sizes = 66) {
    const padding = 3;
    const rowInset = 2.6;
    const rest = Array.isArray(sizes) ? sizes : Array(headings.length - 1).fill((width - sizes) / (headings.length - 1));
    const widths = [width - rest.reduce((sum, size) => sum + size, 0), ...rest];
    const columnX = index => x + padding + widths.slice(0, index).reduce((sum, size) => sum + size, 0);
    const cellLines = row => row.map((value, index) => lines(value, 9.5, widths[index] - 2 * padding));
    const lineCount = cells => Math.max(...cells.map(cell => cell.length));
    function tableHeader() {
      doc.setFillColor("#e7f2f4");
      doc.rect(x, y, width, 7, "F");
      style(9, accent);
      headings.forEach((heading, index) => doc.text(heading, columnX(index), y + 4.8));
      y += 7;
    }
    const firstHeight = lineCount(cellLines(facts[0])) * lineHeight + rowInset;
    ensureSpace(7 + Math.min(firstHeight, bottom - 50));
    tableHeader();
    facts.forEach((row, index) => {
      const cells = cellLines(row);
      const count = lineCount(cells);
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
          cells.forEach((cell, column) => { if (cell[i]) doc.text(cell[i], columnX(column), rowY); });
        }
        y += height;
        first = end;
      }
      doc.setDrawColor(rule);
      doc.line(x, y, x + width, y);
    });
    y += 3;
  }

  function chart({ title, rows, max }, comparison = false) {
    const bars = rows.map(row => ({ ...row, labels: lines(row.label, 9, width - 43) }));
    const chartHeight = bars.reduce((height, bar) => height + bar.labels.length * lineHeight + 5, 6);
    ensureSpace(chartHeight <= bottom - 43 ? chartHeight : 21);
    body(title, 11, accent);
    y += 1;
    for (const [index, { labels, value, display }] of bars.entries()) {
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
        doc.setFillColor(comparison && index === 1 ? "#98541f" : "#087486");
        doc.rect(x, y, width * Math.min(value / max, 1), 2.5, "F");
      }
      y += 5;
    }
  }

  function titledTable({ title, headings, rows, summary, widths = 74 }) {
    y += 3;
    ensureSpace(13 + rows.length * (lineHeight + 2.6) + (summary ? 2 * lineHeight : 0));
    body(title, 11, accent);
    y += 1;
    table(rows, headings, widths);
    if (summary) body(summary);
  }

  function pairComparison({ title, prices, plots, corrections, method, summary }) {
    titledTable({ title, ...prices });
    if (plots) table(plots.rows, plots.headings, plots.widths);
    table(corrections.rows, corrections.headings, corrections.widths);
    body(summary);
    y += 1;
    body(method, 8.5, muted);
    y += 3;
  }

  function priceTrendChart({ title, text: summary, image }) {
    const height = width * CHART_HEIGHT / CHART_WIDTH;
    y += 3;
    ensureSpace(height + 9 + lines(summary, 9.5, width).length * lineHeight);
    body(title, 11, accent);
    y += 1;
    doc.addImage(image(), "PNG", x, y, width, height);
    y += height + 2;
    if (summary) body(summary);
    y += 3;
  }

  function priceComparison(comparison) {
    const entries = reportComparisonRows(comparison);
    ensureSpace(44);
    chart({ title: comparison.title, max: Math.max(comparison.mean, comparison.rate),
      rows: entries.slice(0, 2).map(([label, value, display]) => ({ label, value, display })) }, true);
    body(entries[2][0] + "  " + entries[2][2], 10.5, accent);
    y += 3;
  }

  function transactionMap(map) {
    const subject = map.demo ? null : sharedSubject(report.location);
    const layout = transactionMapLayout(map.points, subject?.point);
    if (!layout) return;
    const scale = width / layout.width, mapHeight = layout.height * scale;
    // Mapa i lista jej numerów zostają na jednej stronie.
    ensureSpace(Math.min(mapHeight + 24 + (subject ? lineHeight : 0) + layout.labels.length * (lineHeight + 2.6), bottom - 43));
    body("Rozmieszczenie adresów transakcji", 12, accent);
    y += 2;
    if (basemap) doc.addImage(basemap, "PNG", x, y, width, mapHeight);
    else {
      doc.setFillColor("#eef4f5");
      doc.rect(x, y, width, mapHeight, "F");
      doc.setDrawColor("#dce8eb");
      for (let i = 1; i < 8; i++) doc.line(x + width * i / 8, y, x + width * i / 8, y + mapHeight);
      for (let i = 1; i < 4; i++) doc.line(x, y + mapHeight * i / 4, x + width, y + mapHeight * i / 4);
    }
    doc.setDrawColor(rule);
    doc.rect(x, y, width, mapHeight);
    style(9, accent);
    doc.text("N", x + width - 5, y + 6, { align: "center" });
    doc.setFillColor("#087486");
    doc.setDrawColor("#ffffff");
    for (const { x: px, y: py } of layout.points) doc.circle(x + px * scale, y + py * scale, 0.9, "FD");
    for (const { x: px, y: py, number } of layout.labels) {
      doc.setFillColor("#123c4b");
      doc.circle(x + px * scale, y + py * scale, 2.8, "FD");
      style(7, "#ffffff");
      doc.text(String(number), x + px * scale, y + py * scale + 0.85, { align: "center" });
    }
    const subjectMark = (left, top, size) => {
      doc.setFillColor(subjectColor);
      doc.rect(left, top, size, size, "FD");
    };
    if (subject) subjectMark(x + layout.subject.x * scale - 2.2, y + layout.subject.y * scale - 2.2, 4.4);
    y += mapHeight + 2;
    if (subject) {
      subjectMark(x, y + 1, 3);
      style(8.5, ink);
      const label = location.point.role === "street" ? "Punkt orientacyjny ulicy" : "Nieruchomość analizowana";
      doc.text(lines(label + " · " + subject.title, 8.5, width - 5)[0], x + 4.5, y + 3.6);
      y += lineHeight;
    }
    const mapped = layout.points.reduce((count, point) => count + point.count, 0);
    body("Transakcje na mapie " + reportNumber(mapped) + " · Punkty " + reportNumber(layout.points.length)
      + (basemap ? " · © OpenStreetMap contributors" : " · WGS 84"), 8.5, muted);
    if (layout.labels.length) {
      if (layout.named > layout.labels.length) {
        body("Numery oznaczają " + layout.labels.length + " z " + layout.named + " punktów z opisem adresowym.", 8.5, muted);
      }
      const priced = layout.labels.some(({ average }) => average != null);
      table(layout.labels.map(({ number, address, count, average }) => [number + "  " + address, reportNumber(count),
        ...(priced ? [average == null ? "—" : reportNumber(map.unit === " zł" ? Math.round(average) : average, map.unit)] : [])]),
      ["Numer i adres", "Transakcje", ...(priced ? [map.unit === " zł" ? "Śr. cena" : "Śr. cena/m²"] : [])], priced ? 102 : 140);
    }
  }

  const { location, sections: reportSections } = report;
  const appendix = reportSections.find(section => section.appendix)?.appendix;
  const locationFacts = [
    ["Miejscowość", location.place?.name],
    ["Adres", appendix?.unitReport?.address ?? [location.street?.name, location.street?.number].filter(Boolean).join(" ")],
    ["Numer lokalu", !appendix?.unitReport && report.unitNumber],
    ["Gmina", location.gmina?.name],
    ["Powiat", location.powiat?.name],
    ["Województwo", location.voivodeship?.name],
    ["Obręb", location.district?.name],
    ["Działka", location.parcel?.id],
  ].filter(([, value]) => value);
  header("Raport zbiorczy nieruchomości", 22, 42);
  body("Sporządzono " + clock.format(date) + " · czas polski", 9, muted);
  y += 3;
  sectionHeader({ label: "Dane nieruchomości" });
  if (locationFacts.length) table(locationFacts);
  const sections = reportSections.map(({ id }) => id);
  if (sections.includes("rcn") && sections.includes("oferty")) {
    body("Ceny transakcyjne i ofertowe dotyczą oddzielnych prób i filtrów.", 8.5, muted);
  }
  y += 3;
  for (const section of reportSections) {
    if (section.appendix) continue;
    sectionHeader(section);
    if (section.facts.length) table(section.facts);
    for (const row of section.rows) body(row);
    if (section.chart) {
      y += 3;
      chart(section.chart);
    }
    if (section.averages) titledTable(section.averages);
    if (section.priceTrend) priceTrendChart(section.priceTrend);
    if (section.comparison) priceComparison(section.comparison);
    if (section.map) transactionMap(section.map);
    if (section.nearest) titledTable(section.nearest);
    if (section.pairs) pairComparison(section.pairs);
    if (section.offers?.length) table(section.offers.map(row => [
      [row.location, row.source].filter(Boolean).join(" · ") || "Oferta",
      [reportNumber(row.area, " m²"), reportNumber(row.price, " zł"), reportNumber(row.priceM2, " zł/m²")].join(" · "),
    ]), ["Lokalizacja i portal", "Powierzchnia · cena · stawka"], 87);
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
  if (appendix) {
    doc.setPage(pages);
    writeParcelPdf(doc, font, { ...appendix, date }, true);
  }
  return doc;
}

export async function downloadCombinedPdf(report, signal) {
  const map = report.sections.find(section => section.map)?.map;
  const layout = map && !map.demo ? transactionMapLayout(map.points, sharedSubject(report.location)?.point) : null;
  const [{ JsPDF, font }, basemap] = await Promise.all([
    loadPdfResources(signal), layout ? loadTransactionBasemap(layout, signal) : null,
  ]);
  signal.throwIfAborted();
  createCombinedPdf(JsPDF, font, report, new Date(), basemap).save("raport_zbiorczy_" + report.location.gmina.terc7 + ".pdf");
}
