import { addressText, locationLine, sharedSubject } from "../../location/shared.js";
import { continuedLabel, drawLink, keepUnits, LINK_COLOR, loadPdfResources, PLAN_CAPTION, planCaption, planDrawingSize, planLinesNote, writeParcelPdf } from "../dzialki/report-pdf.js";
import { reportComparisonRows, reportNumber, wholeAmount } from "../../location/combined-report.js";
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
const innerHeader = 33;
const subjectColor = "#e0323c";
const clock = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
// Znak nowego wiersza zostaje, a liczba nie rozdziela się od jednostki.
const text = (value) => keepUnits(String(value).replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").replaceAll("–", "-"));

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
  // Numer działki powtarzany na górze strony, na którą przechodzi jej opis.
  let y, continued = null;
  const tableRoom = () => bottom - 50 - (continued ? lineHeight + 1 : 0);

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
    header("Raport zbiorczy", 17, innerHeader);
    if (continued) { body(continuedLabel(continued), 11, accent); y += 1; }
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
  const padding = 3;
  const rowInset = 2.6;
  const lineCount = cells => Math.max(...cells.map(cell => cell.length));
  function columnWidths(headings, sizes) {
    const rest = Array.isArray(sizes) ? sizes : Array(headings.length - 1).fill((width - sizes) / (headings.length - 1));
    return [width - rest.reduce((sum, size) => sum + size, 0), ...rest];
  }
  const rowLines = (row, widths) => row.map((value, index) => lines(value, 9.5, widths[index] - 2 * padding));
  const tableHeight = (rows, headings, sizes) => {
    const widths = columnWidths(headings, sizes);
    return rows.reduce((sum, row) => sum + lineCount(rowLines(row, widths)) * lineHeight + rowInset, 10);
  };
  // Numery linii, przed którymi wolno przerwać wiersz tabeli bez dzielenia np. opisu jednej strefy.
  function rowBreaks(row, widths) {
    const columns = row.map((value, index) => {
      let line = 0;
      const starts = new Set(text(value).split("\n").map(part => {
        const start = line;
        line += lines(part, 9.5, widths[index] - 2 * padding).length;
        return start;
      }));
      return { starts, line };
    });
    return at => columns.every(({ starts, line }) => at >= line || starts.has(at));
  }
  function table(facts, headings = ["Pozycja", "Wartość"], sizes = 66, links = null) {
    const widths = columnWidths(headings, sizes);
    const columnX = index => x + padding + widths.slice(0, index).reduce((sum, size) => sum + size, 0);
    const cellLines = row => rowLines(row, widths);
    function tableHeader() {
      doc.setFillColor("#e7f2f4");
      doc.rect(x, y, width, 7, "F");
      style(9, accent);
      headings.forEach((heading, index) => doc.text(heading, columnX(index), y + 4.8));
      y += 7;
    }
    const firstHeight = lineCount(cellLines(facts[0])) * lineHeight + rowInset;
    ensureSpace(7 + Math.min(firstHeight, tableRoom()));
    tableHeader();
    facts.forEach((row, index) => {
      const cells = cellLines(row);
      const count = lineCount(cells);
      const fullHeight = count * lineHeight + rowInset;
      if (y + fullHeight > bottom && fullHeight <= tableRoom()) {
        newPage();
        tableHeader();
      }
      const canBreak = fullHeight > tableRoom() ? rowBreaks(row, widths) : null;
      for (let first = 0; first < count;) {
        if (y + lineHeight + rowInset > bottom) {
          newPage();
          tableHeader();
        }
        const available = Math.floor((bottom - y - rowInset + 1e-6) / lineHeight);
        let end = Math.min(count, first + available);
        if (canBreak && end < count && !canBreak(end)) {
          let cut = end, next = end;
          while (cut > first && !canBreak(cut)) cut--;
          while (next < count && !canBreak(next)) next++;
          if (cut > first) end = cut;
          else if ((next - first) * lineHeight + rowInset <= tableRoom()) { newPage(); tableHeader(); continue; }
        }
        const height = (end - first) * lineHeight + rowInset;
        doc.setFillColor(index % 2 ? "#f2f6f7" : "#ffffff");
        doc.rect(x, y, width, height, "F");
        style(9.5, ink);
        for (let i = first; i < end; i += 1) {
          const rowY = y + 4.6 + (i - first) * lineHeight;
          cells.forEach((cell, column) => {
            if (!cell[i]) return;
            const linked = links && Object.hasOwn(links, cell[i]);
            if (linked) doc.setTextColor(LINK_COLOR);
            doc.text(cell[i], columnX(column), rowY);
            if (linked) { drawLink(doc, cell[i], links, columnX(column), rowY - 3.6, lineHeight); doc.setTextColor(ink); }
          });
        }
        y += height;
        first = end;
      }
      doc.setDrawColor(rule);
      doc.line(x, y, x + width, y);
    });
    y += 3;
  }

  const chartBars = rows => rows.map(row => ({ ...row, labels: lines(row.label, 9, width - 43) }));
  const barsHeight = bars => bars.reduce((height, bar) => height + bar.labels.length * lineHeight + 5, 6);
  function chart({ title, rows, max }, comparison = false) {
    const bars = chartBars(rows);
    const chartHeight = barsHeight(bars);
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

  const titledTableHeight = ({ headings, rows, summary, widths = 74 }) =>
    9 + tableHeight(rows, headings, widths) + (summary ? lines(summary, 9.5, width).length * lineHeight : 0);
  function titledTable(section) {
    const { title, headings, rows, summary, widths = 74 } = section;
    ensureSpace(Math.min(titledTableHeight(section), bottom - 43));
    y += 3;
    body(title, 11, accent);
    y += 1;
    table(rows, headings, widths);
    if (summary) body(summary);
  }

  function pairComparison({ title, prices, plots, corrections, method, summary }) {
    titledTable({ title, ...prices });
    // Tabela, która mieści się na jednej stronie, nie jest dzielona.
    for (const { rows, headings, widths } of [plots, corrections].filter(Boolean)) {
      ensureSpace(Math.min(tableHeight(rows, headings, widths), bottom - 43));
      table(rows, headings, widths);
    }
    body(summary);
    y += 1;
    body(method, 8.5, muted);
    y += 3;
  }

  const trendHeight = width * CHART_HEIGHT / CHART_WIDTH;
  const priceTrendHeight = ({ text: summary }) => trendHeight + 14 + lines(summary, 9.5, width).length * lineHeight;
  function priceTrendChart({ title, text: summary, image }) {
    const height = trendHeight;
    ensureSpace(priceTrendHeight({ text: summary }));
    y += 3;
    body(title, 11, accent);
    y += 1;
    doc.addImage(image(), "PNG", x, y, width, height);
    y += height + 2;
    if (summary) body(summary.replaceAll("(-", "(−"));
    y += 3;
  }

  const comparisonHeight = 33;
  function priceComparison(comparison) {
    const entries = reportComparisonRows(comparison);
    ensureSpace(comparisonHeight);
    chart({ title: comparison.title, max: Math.max(comparison.mean, comparison.rate),
      rows: entries.slice(0, 2).map(([label, value, display]) => ({ label, value, display })) }, true);
    body(entries[2][0] + "  " + entries[2][2], 10.5, accent);
    y += 3;
  }

  function preparedMap(map) {
    const subject = map.demo ? null : sharedSubject(report.location);
    const layout = transactionMapLayout(map.points, subject?.point);
    if (!layout) return null;
    const scale = width / layout.width, mapHeight = layout.height * scale;
    // Mapa i lista jej numerów zostają na jednej stronie.
    const height = Math.min(mapHeight + 24 + (subject ? lineHeight : 0) + layout.labels.length * (lineHeight + 2.6), bottom - 43);
    return { map, subject, layout, scale, mapHeight, height };
  }
  function transactionMap({ map, subject, layout, scale, mapHeight, height }) {
    ensureSpace(height);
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
        ...(priced ? [average == null ? "—" : wholeAmount(average, map.unit)] : [])]),
      ["Numer i adres", "Transakcje", ...(priced ? [map.unit === " zł" ? "Śr. cena" : "Śr. cena/m²"] : [])], priced ? 102 : 140);
    }
  }

  // Bloki idą po kolei, ale gdy następny nie mieści się na stronie, wolne miejsce zajmuje pierwszy, który się mieści.
  function flow(blocks) {
    while (blocks.length) {
      const fitting = blocks.findIndex(({ height }) => y + height <= bottom);
      blocks.splice(Math.max(fitting, 0), 1)[0].draw();
    }
  }

  // Opis działek i lokalu z Analizy działki, a na końcu widoki mapy.
  function parcelAppendix({ parcels, snapshots, unitReport }) {
    const facts = parcels.map(({ id, fields, planDrawing, links }) => ({ id, planDrawing, links, title: "Działka " + id, rows: fields.map(([label, value]) => [label, value || "Brak danych"]) }));
    let linesNote = planLinesNote(snapshots);
    sectionHeader({ label: "Analiza działki", facts: facts[0]?.rows });
    for (const { id, title, rows, planDrawing, links } of facts) {
      ensureSpace(30);
      body(title, 11, accent);
      continued = id;
      y += 1;
      if (rows.length) table(rows, undefined, undefined, links);
      y += 3;
      if (planDrawing) {
        const spare = 2 + (linesNote ? lineHeight : 0), size = planDrawingSize(bottom - y - spare);
        ensureSpace(size.height + PLAN_CAPTION + spare);
        body(planCaption(planDrawing), 8.5, muted);
        doc.addImage(planDrawing.image, "PNG", x, y, size.width, size.height);
        y += size.height + 1.5;
        if (linesNote) body(linesNote, 8.5, muted);
        linesNote = "";
        y += 3.5;
      }
      continued = null;
    }
    // Te same dane lokalu są już w części „Weryfikacja nieruchomości”.
    if (unitReport && !sections.includes("verification")) {
      const { address, climateTitle, climate, energy } = unitReport;
      ensureSpace(13 + (climate.length + energy.length + 1) * lineHeight);
      body("Lokal mieszkalny", 11, accent);
      y += 1;
      for (const row of ["Adres: " + address, climateTitle, ...climate, ...energy]) body(row);
      y += 5;
    }
    if (snapshots.length) writeParcelPdf(doc, font, { snapshots, drawn: parcels.filter(parcel => parcel.planDrawing).map(({ id }) => id) }, { y, bottom, top: innerHeader + 10, newPage() { newPage(); return y; } });
  }

  const { location, sections: reportSections } = report;
  const appendix = reportSections.find(section => section.appendix)?.appendix;
  const locationFacts = [
    ["Miejscowość", location.place?.name],
    ["Adres", appendix?.unitReport?.address ?? addressText(location)],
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
    const { chart: bands, averages, priceTrend, comparison, nearest } = section, map = section.map && preparedMap(section.map);
    flow([
      bands && { height: barsHeight(chartBars(bands.rows)) + 3, draw() { y += 3; chart(bands); } },
      averages && { height: titledTableHeight(averages), draw: () => titledTable(averages) },
      priceTrend && { height: priceTrendHeight(priceTrend), draw: () => priceTrendChart(priceTrend) },
      comparison && { height: comparisonHeight, draw: () => priceComparison(comparison) },
      map && { height: map.height, draw: () => transactionMap(map) },
      nearest && { height: titledTableHeight(nearest), draw: () => titledTable(nearest) },
    ].filter(Boolean));
    if (section.pairs) pairComparison(section.pairs);
    if (section.offersTitle) { ensureSpace(30); y += 3; body(section.offersTitle, 11, accent); y += 1; }
    if (section.offers?.length) table(section.offers.map(row => [
      [row.location, row.source].filter(Boolean).join(" · ") || "Oferta",
      [reportNumber(row.area, " m²"), reportNumber(row.price, " zł"), wholeAmount(row.priceM2, " zł/m²")].join(" · "),
    ]), ["Lokalizacja i portal", "Powierzchnia · cena · stawka"], 87);
    y += 6;
  }
  if (appendix) parcelAppendix(appendix);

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
  const map = report.sections.find(section => section.map)?.map;
  const layout = map && !map.demo ? transactionMapLayout(map.points, sharedSubject(report.location)?.point) : null;
  const [{ JsPDF, font }, basemap] = await Promise.all([
    loadPdfResources(signal), layout ? loadTransactionBasemap(layout, signal) : null,
  ]);
  signal.throwIfAborted();
  createCombinedPdf(JsPDF, font, report, new Date(), basemap).save("raport_zbiorczy_" + report.location.gmina.terc7 + ".pdf");
  return { basemapMissing: Boolean(layout && !basemap) };
}
