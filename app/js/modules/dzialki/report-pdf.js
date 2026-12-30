const VENDOR = new URL("../../../vendor/dzialki/pdf/", import.meta.url);
const JSPDF_INTEGRITY = "sha256-5lUfzcMvCdaFOyxRJtGNAdlEfg2mGKQaEevu4PbCDVQ=";
const FONT_INTEGRITY = "sha256-9fVSyMXtth/m77gkuvTU3kexqGiatJJf9D971qTr7OU=";
const FONT_FILE = "NotoSans-Regular.ttf";
let libraryTask;
let fontTask;

function loadLibrary() {
  libraryTask ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("jspdf.umd.min.js", VENDOR).href;
    script.integrity = JSPDF_INTEGRITY;
    script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error("Brak generatora PDF."));
    script.onerror = () => { script.remove(); reject(new Error("Nie udało się wczytać generatora PDF. Spróbuj ponownie.")); };
    document.head.append(script);
  }).catch(error => { libraryTask = undefined; throw error; });
  return libraryTask;
}

function loadFont() {
  fontTask ??= fetch(new URL(FONT_FILE, VENDOR), { integrity: FONT_INTEGRITY, signal: AbortSignal.timeout(10000) })
    .then(async response => {
      if (!response.ok) throw new Error("Nie udało się wczytać czcionki.");
      const data = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
      return btoa(binary);
    }).catch(() => { fontTask = undefined; throw new Error("Nie udało się wczytać czcionki raportu. Spróbuj ponownie."); });
  return fontTask;
}

// Rysunek planu wypełnia wolne miejsce na stronie, ale nie jest mniejszy niż 115 mm.
export const PLAN_CAPTION = 5.2;
export function planDrawingSize(room, ratio = 420 / 620) {
  const available = (room - PLAN_CAPTION) / ratio;
  const width = available >= 115 ? Math.min(160, available) : 160;
  return { width, height: width * ratio };
}
export const planCaption = ({ id, source }) => "Rysunek planu miejscowego z obrysem działki " + id + " · " + source;

// Opis linii zabudowy jest w raporcie raz: w oznaczeniach MPZP pod mapą, a bez nich pod pierwszym rysunkiem planu.
export const MPZP_LEGEND = "Orientacyjne oznaczenia MPZP";
export const planLinesNote = snapshots => snapshots.some(map => map.legends.some(({ label }) => label === MPZP_LEGEND)) ? ""
  : "Typowe oznaczenie linii zabudowy: puste trójkąty - nieprzekraczalna, pełne - obowiązująca.";

// Liczba nie rozdziela się od jednostki ani od „ok.” na końcu wiersza.
export const keepUnits = value => value.replace(/(\d) (?=(?:zł|m|km|m²|ha)(?![\p{L}\d]))/gu, "$1\u00a0").replace(/(?<!\p{L})(ok\.) (?=\d)/gu, "$1\u00a0").replace(/% (?=działki)/g, "%\u00a0");

// Wiersz wymieniony w linkach otwiera w PDF podany adres.
export function drawLink(doc, line, links, x, top, height) {
  const url = links && Object.hasOwn(links, line) ? links[line] : null;
  if (url) doc.link(x, top, doc.getTextWidth(line), height, { url });
}
export const LINK_COLOR = "#0b6378";

export const continuedLabel = id => "Działka " + id + " (cd.)";

export function createParcelPdf(JsPDF, font, parcels, snapshots, date = new Date(), unitReport = null) {
  const doc = new JsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: "Raport o nieruchomości", author: "Centrum Analiz Nieruchomości" });
  writeParcelPdf(doc, font, { parcels, snapshots, date, unitReport });
  return doc;
}

// Raport zbiorczy podaje w `page` miejsce na swojej stronie i dopisuje tylko widoki mapy z legendami.
// `drawn` wymienia działki, których rysunek planu jest już w raporcie.
export function writeParcelPdf(doc, font, { parcels = [], snapshots, drawn = [], date = new Date(), unitReport = null }, page = null) {
  if (!parcels.length && !snapshots.length) throw new Error("Raport jest pusty.");
  doc.addFileToVFS(FONT_FILE, font);
  doc.addFont(FONT_FILE, "NotoSans", "normal");
  doc.setFont("NotoSans", "normal");
  const margin = 16, width = 178, bottom = page?.bottom ?? 278;
  const heading = page ? { size: 11, color: "#075b70" } : { size: 15, color: "#084b5b" };
  const top = page?.top ?? 16;
  const drawings = new Set(drawn), described = new Set();
  // Numer działki powtarzany na górze strony, na którą przechodzi jej opis.
  let y = page?.y ?? 16, continued = null, linesNote = drawn.length ? "" : planLinesNote(snapshots);
  const dateLabel = new Intl.DateTimeFormat("pl-PL", { dateStyle: "long", timeStyle: "short" }).format(date);
  function nextPage() {
    if (page) y = page.newPage();
    else { doc.addPage(); y = 16; }
    if (continued) paragraph(continuedLabel(continued), { size: 11, color: "#084b5b" });
  }
  function ensureSpace(height) { if (y + height > bottom) nextPage(); }
  function wrap(value, size, availableWidth) {
    doc.setFontSize(size);
    return doc.splitTextToSize(keepUnits(String(value).replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").replace(/[–—]/g, "-")), availableWidth);
  }
  function paragraphHeight(value, size, availableWidth) {
    return wrap(value, size, availableWidth).length * (size * 0.46) + 1.4;
  }
  function paragraph(value, { size = 10, color = "#172b3a", indent = 0, swatch = null, x = margin, availableWidth = width, links = null } = {}) {
    // Każdy wiersz źródłowy, np. opis jednej strefy, przechodzi na nową stronę w całości.
    const rows = String(value).split("\n").map(row => wrap(row, size, availableWidth - indent));
    const lineHeight = size * 0.46;
    for (const [part, lines] of rows.entries()) {
      if (lines.length * lineHeight <= bottom - top) ensureSpace(lines.length * lineHeight);
      for (const [index, line] of lines.entries()) {
        ensureSpace(lineHeight);
        if (swatch && !part && !index) { doc.setFillColor(swatch); doc.rect(x, y + 0.5, 3, 3, "F"); }
        doc.setFontSize(size);
        doc.setTextColor(links && Object.hasOwn(links, line) ? LINK_COLOR : color);
        doc.text(line, x + indent, y, { baseline: "top" });
        drawLink(doc, line, links, x + indent, y, lineHeight);
        y += lineHeight;
      }
    }
    y += 1.4;
  }
  function planDrawing(drawing) {
    drawings.add(drawing.id);
    const note = linesNote, noteHeight = note ? paragraphHeight(note, 8, width) + 3 : 0;
    linesNote = "";
    const size = planDrawingSize(bottom - y - noteHeight);
    ensureSpace(size.height + PLAN_CAPTION + noteHeight);
    paragraph(planCaption(drawing), { size: 8, color: "#4c606c" });
    doc.addImage(drawing.image, "PNG", margin, y, size.width, size.height);
    y += size.height + 3;
    if (note) paragraph(note, { size: 8, color: "#4c606c" });
  }
  function title(label) {
    ensureSpace(16);
    paragraph(label, heading);
  }
  function layoutLegend(legend) {
    const count = legend.columns === 2 ? 2 : 1;
    const gap = 8;
    const columnWidth = (width - (count - 1) * gap) / count;
    const split = Math.ceil(legend.rows.length / count);
    const columns = Array.from({ length: count }, (_, i) => {
      const rows = legend.rows.slice(i * split, (i + 1) * split);
      const height = rows.reduce((total, [swatch, label]) => total + paragraphHeight(label, 9, columnWidth - (swatch ? 6 : 0)), 0);
      return { rows, height, x: margin + i * (columnWidth + gap) };
    });
    const rowsHeight = Math.max(...columns.map(column => column.height));
    const notes = legend.notes ?? [];
    const notesHeight = notes.reduce((total, text) => total + paragraphHeight(text, 9, width), 0);
    return { label: legend.label, columns, columnWidth, rowsHeight, notes,
      height: paragraphHeight(legend.label, heading.size, width) + rowsHeight + notesHeight };
  }
  function legendBlock(legend) {
    ensureSpace(legend.height);
    paragraph(legend.label, heading);
    const top = y;
    for (const { rows, x } of legend.columns) {
      y = top;
      for (const [swatch, label] of rows) {
        paragraph(label, { size: 9, indent: swatch ? 6 : 0, swatch, x, availableWidth: legend.columnWidth });
      }
    }
    if (legend.columns.length > 1) y = top + legend.rowsHeight;
    for (const text of legend.notes) paragraph(text, { size: 9, color: "#4c606c" });
  }
  function header() {
    paragraph("CENTRUM ANALIZ NIERUCHOMOŚCI", { size: 9, color: "#0b6378" });
    paragraph("Raport o nieruchomości", { size: 23 });
    paragraph(dateLabel, { size: 9, color: "#4c606c" });
    doc.setDrawColor("#cbd7dd");
    doc.line(margin, y + 2, margin + width, y + 2);
    y += 9;
  }
  if (!page) header();
  if (parcels.length) {
    title("Działki");
    for (const parcel of parcels) {
      ensureSpace(40);
      paragraph(parcel.id, { size: 13, color: "#084b5b" });
      continued = parcel.id;
      for (const [label, value] of parcel.fields) paragraph(label + ": " + (value || "Brak danych"), { links: parcel.links });
      if (parcel.planDrawing) planDrawing(parcel.planDrawing);
      continued = null;
      y += 5;
    }
  }
  if (unitReport) {
    ensureSpace(31);
    title("Lokal mieszkalny");
    paragraph("Adres: " + unitReport.address);
    ensureSpace(16);
    paragraph(unitReport.climateTitle, { size: 11, color: "#084b5b" });
    for (const row of unitReport.climate) paragraph(row);
    ensureSpace(14);
    for (const [index, row] of unitReport.energy.entries()) {
      paragraph(row, index === 0 ? { size: 11, color: "#084b5b" } : {});
    }
  }
  for (const [index, map] of snapshots.entries()) {
    const label = "Widok mapy " + (index + 1), layerList = "Włączone warstwy: " + map.layers.join(", ");
    // Ta sama legenda jest w raporcie raz, przy pierwszej mapie, której dotyczy.
    const unseen = item => item.legends.filter(legend => !described.has(JSON.stringify(legend)));
    const fresh = unseen(map), legends = fresh.map(layoutLegend);
    for (const legend of fresh) described.add(JSON.stringify(legend));
    const next = snapshots[index + 1];
    const paired = !fresh.length && next && !unseen(next).length;
    const captionHeight = map.attributions ? paragraphHeight(map.attributions, 8, width) : 0;
    const first = legends[0];
    const full = Math.min(131, map.height * width / map.width);
    const around = paragraphHeight(label, heading.size, width) + paragraphHeight(layerList, 9, width) + captionHeight + 7;
    // Dwie mapy bez nowej legendy dzielą stronę na pół.
    const half = Math.min(full, (bottom - top) / 2 - around);
    let limit = full;
    if (!page && index === 0) { if (parcels.length || unitReport) nextPage(); }
    else {
      const room = bottom - y - around - (first?.height ?? 0);
      if (room >= half - 0.5) limit = Math.min(full, room);
      else if (y > top + 25) nextPage();
    }
    if (paired && y <= top + 25) limit = half;
    title(label);
    paragraph(layerList, { size: 9 });
    const imageLimit = first?.columns.length > 1
      ? Math.min(131, Math.max(60, bottom - y - 7 - captionHeight - first.height - 0.1))
      : limit;
    const scale = Math.min(width / map.width, imageLimit / map.height);
    const imageWidth = map.width * scale, imageHeight = map.height * scale;
    ensureSpace(imageHeight + captionHeight + 7);
    doc.addImage(map.image, "PNG", margin + (width - imageWidth) / 2, y, imageWidth, imageHeight);
    y += imageHeight + 3;
    if (map.attributions) paragraph(map.attributions, { size: 8, color: "#4c606c" });
    y += 4;
    for (const legend of legends) legendBlock(legend);
    // Rysunek z otwartego popupu, gdy samej działki nie ma na liście raportu.
    if (map.planDrawing && !drawings.has(map.planDrawing.id)) planDrawing(map.planDrawing);
  }
  if (page) return;
  const lastPage = doc.getNumberOfPages();
  for (let number = 1; number <= lastPage; number++) {
    doc.setPage(number);
    doc.setDrawColor("#cbd7dd");
    doc.line(margin, 282, margin + width, 282);
    doc.setTextColor("#4c606c");
    doc.setFontSize(8);
    doc.text("Centrum Analiz Nieruchomości", margin, 287);
    doc.text(number + " / " + lastPage, margin + width, 287, { align: "right" });
  }
}

export async function loadPdfResources(signal) {
  const [JsPDF, font] = await Promise.all([loadLibrary(), loadFont()]);
  signal.throwIfAborted();
  return { JsPDF, font };
}

export async function downloadParcelPdf(parcels, snapshots, signal, unitReport) {
  const { JsPDF, font } = await loadPdfResources(signal);
  const doc = createParcelPdf(JsPDF, font, parcels, snapshots, new Date(), unitReport);
  doc.save("raport-nieruchomosc-" + new Date().toISOString().slice(0, 10) + ".pdf");
}
