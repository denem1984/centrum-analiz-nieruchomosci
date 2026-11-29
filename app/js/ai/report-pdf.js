import { loadPdfResources } from "../modules/dzialki/report-pdf.js";
import { AI_SECTIONS } from "./contract.js";

const margin = 18;
const width = 174;
const bottom = 272;

function createPdf(JsPDF, font, label, { lines }) {
  const doc = new JsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: label + " – raport Gemini", author: "Centrum Analiz Nieruchomości" });
  doc.addFileToVFS("NotoSans-Regular.ttf", font);
  doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  doc.setFont("NotoSans", "normal");
  let y;

  function header() {
    doc.setFillColor("#e7f2f4");
    doc.rect(0, 0, 210, 40, "F");
    doc.setTextColor("#005668");
    doc.setFontSize(10);
    doc.text("Centrum Analiz Nieruchomości · Raport Gemini", margin, 14);
    doc.setTextColor("#172b3a");
    doc.setFontSize(22);
    doc.text(label, margin, 29);
    y = 52;
  }
  function nextPage() {
    doc.addPage();
    header();
  }
  function paragraph(value, { size = 10.5, color = "#172b3a", step = 5.6 } = {}) {
    const style = () => { doc.setFontSize(size); doc.setTextColor(color); };
    style();
    for (const row of doc.splitTextToSize(value, width)) {
      if (y > bottom) { nextPage(); style(); }
      doc.text(row, margin, y);
      y += step;
    }
  }

  header();
  paragraph(lines[0], { size: 12, step: 6.5 });
  paragraph(lines[1], { size: 9.5, color: "#536572" });
  y += 5;
  const headings = Object.values(AI_SECTIONS);
  for (const line of lines.slice(2)) {
    if (headings.includes(line)) {
      if (y + 20 > bottom) nextPage();
      doc.setDrawColor("#d4dfe6");
      doc.line(margin, y - 3, 192, y - 3);
      y += 4;
      paragraph(line, { size: 13, color: "#005668", step: 7 });
    } else {
      paragraph(line);
      y += 4;
    }
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor("#d4dfe6");
    doc.line(margin, 281, 192, 281);
    doc.setFontSize(9);
    doc.setTextColor("#536572");
    doc.text(page + " / " + pages, 192, 287, { align: "right" });
  }
  return doc;
}

export async function downloadAiPdf(label, report, module, signal, isCurrent) {
  const { JsPDF, font } = await loadPdfResources(signal);
  signal.throwIfAborted();
  if (isCurrent()) createPdf(JsPDF, font, label, report).save("raport-gemini-" + module + ".pdf");
}
