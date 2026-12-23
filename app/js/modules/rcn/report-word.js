import { formatOfferNumber as format } from "../oferty/results.js";
import { appendOfferAnalysis } from "./report-word-offers.js";
import { placePairs } from "./report-word-pairs.js";
import { addOffersSection } from "./report-word-footer.js";
import { appendRcnMapLegend } from "./report-word-map-legend.js";
import { MARKER_COLOR, markSubjectOnMap } from "./report-word-map-marker.js";
import { placePriceChart } from "./report-word-chart.js";
import { placeSubjectLocation, readSubjectLocation } from "./report-word-location.js";
import { placeUnitGroups } from "./report-word-groups.js";
import { placeSimilarity } from "./report-word-similar.js";
import { placeSubjectComparison } from "./report-word-subject.js";
import { updateReportText } from "./report-word-text.js";
import { qualificationFacts } from "./rates.js";
import { rateLabel } from "./records.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const documentPath = "word/document.xml";
const utf8 = new TextEncoder();
const levelLabels = [
  ["1–2 piętro", "Kondygnacje 1–2"],
  ["3–4 piętro", "Kondygnacje 3–4"],
  ["5 piętro i wyżej", "Kondygnacja 5 lub wyższa"],
  ["piętrem, ekspozycją", "kondygnacją, ekspozycją"],
  ["ekspozycji, piętra oraz", "ekspozycji, kondygnacji oraz"],
];
const templateNotices = [
  "Zmiana ta pokazuje kierunek rynku w analizowanym okresie i powinna być interpretowana łącznie z liczbą transakcji, rozrzutem cen oraz cechami nieruchomości podobnych.",
  "Grupy obejmujące mniej niż trzy transakcje mają charakter orientacyjny i nie powinny być podstawą samodzielnych wniosków.",
  "Nie stanowi operatu szacunkowego ani opinii rzeczoznawcy majątkowego w rozumieniu przepisów o gospodarce nieruchomościami i nie powinien być jedyną podstawą decyzji o charakterze transakcyjnym, kredytowym lub podatkowym.",
];

function wordParagraph(xml, text, kind) {
  function node(name, parent) {
    const element = xml.createElementNS(word, "w:" + name);
    parent?.append(element);
    return element;
  }
  const p = node("p");
  if (kind) {
    const props = node("pPr", p);
    node("pStyle", props).setAttributeNS(word, "w:val", kind === "title" ? "Title" : "Heading1");
    node("keepNext", props);
  }
  const run = node("r", p);
  if (kind) {
    const props = node("rPr", run);
    node("b", props);
    node("color", props).setAttributeNS(word, "w:val", "000000");
    node("sz", props).setAttributeNS(word, "w:val", kind === "title" ? "44" : "36");
  }
  node("t", run).textContent = String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
  return p;
}

function readDocument(xmlText, window) {
  const xml = new window.DOMParser().parseFromString(xmlText, "application/xml");
  const body = xml.getElementsByTagNameNS(word, "body")[0];
  if (xml.querySelector("parsererror") || !body || xml.documentElement.namespaceURI !== word) {
    throw new Error("Nie udało się odczytać treści raportu RCN.");
  }
  return { xml, body };
}

function zipWord(cfb, archive) {
  return new Blob([cfb.write(archive, { type: "array", fileType: "zip", compression: true })], { type: mime });
}

function updateLevelLabels(body) {
  let changed = false;
  for (const node of body.getElementsByTagNameNS(word, "t")) {
    const text = node.textContent;
    if (text === "Piętro") {
      // The original table column is narrow. Keep its width and allow a natural break.
      const hyphen = body.ownerDocument.createElementNS(word, "w:softHyphen");
      const tail = body.ownerDocument.createElementNS(word, "w:t");
      node.textContent = "Kondy";
      tail.textContent = "gnacja";
      node.after(hyphen, tail);
      changed = true;
      continue;
    }
    const updated = levelLabels.reduce((value, [oldLabel, newLabel]) => value.replaceAll(oldLabel, newLabel), text);
    if (text !== updated) {
      node.textContent = updated;
      changed = true;
    }
  }
  return changed;
}

export function omitWordTemplateNotices(body) {
  let changed = false;
  for (const paragraph of Array.from(body.children).filter(node => node.localName === "p")) {
    const runs = Array.from(paragraph.getElementsByTagNameNS(word, "t"));
    const text = runs.map(run => run.textContent).join("").trimEnd();
    const notice = templateNotices.find(value => text === value || text.endsWith(" " + value));
    if (!notice) continue;
    let remaining = text.slice(0, -notice.length).trimEnd().length;
    if (!remaining) paragraph.remove();
    else {
      // Trim the suffix across runs without changing the formatting of the preceding result.
      for (const run of runs) {
        run.textContent = run.textContent.slice(0, remaining);
        remaining -= run.textContent.length;
      }
    }
    changed = true;
  }
  return changed;
}

function appendQualification(xml, body, analysis) {
  function element(name) {
    return xml.createElementNS(word, "w:" + name);
  }
  const header = wordParagraph(xml, "Kwalifikacja stawek RCN", "heading");
  const table = element("tbl");
  const props = element("tblPr");
  const style = element("tblStyle");
  style.setAttributeNS(word, "w:val", "TableGrid");
  props.append(style);
  table.append(props);
  const grid = element("tblGrid");
  for (const width of ["4100", "4900"]) {
    const column = element("gridCol");
    column.setAttributeNS(word, "w:w", width);
    grid.append(column);
  }
  table.append(grid);
  for (const [label, value] of qualificationFacts(analysis)) {
    const row = element("tr");
    for (const text of [label, typeof value === "number" ? format(value, label.endsWith("transakcyjna") ? " zł/m²" : "") : value]) {
      const cell = element("tc");
      cell.append(wordParagraph(xml, text));
      row.append(cell);
    }
    table.append(row);
  }
  // Existing transaction tables, chart images and footers stay intact.
  const paragraphs = Array.from(body.children).filter(node => node.localName === "p" && node.textContent.trim());
  const firstSection = paragraphs.find(node => node.getElementsByTagNameNS(word, "pStyle")[0]
    ?.getAttributeNS(word, "val") === "Heading1");
  if (firstSection) firstSection.before(header, table);
  else if (paragraphs[0]) paragraphs[0].after(header, table);
  else body.prepend(header, table);
}

async function openWord(blob, cfb, window) {
  const archive = cfb.read(new Uint8Array(await blob.arrayBuffer()), { type: "array" });
  const part = cfb.find(archive, "/" + documentPath);
  if (!part?.content) throw new Error("Raport RCN nie zawiera dokumentu Word.");
  return { archive, part, ...readDocument(new TextDecoder("utf-8", { fatal: true }).decode(part.content), window) };
}

// Bez oceny dla samej nieruchomości raport zostaje przy ocenie od środka transakcji.
async function subjectLocation({ blob, centre }, body, archive, cfb, window) {
  const source = blob && await openWord(blob, cfb, window).catch(() => null);
  const score = source && readSubjectLocation(source.body, cfb, source.archive, window);
  return score && placeSubjectLocation(body, score, cfb, archive, window) ? { centre, summary: score.summary } : undefined;
}

export async function prepareRcnWord(base, offers, rcn, cfb, window, records, { analysis, details, subject } = {}) {
  const { archive, part, xml, body } = await openWord(base, cfb, window);
  const updated = updateLevelLabels(body);
  const noticesRemoved = omitWordTemplateNotices(body);
  if (details) {
    const location = subject && await subjectLocation(subject, body, archive, cfb, window);
    placePriceChart(body, details.chart, cfb, archive, window);
    updateReportText(body, { ...details, location, nearby: subject?.nearby });
    if (details.kind === "built" && details.unit !== "none") placeUnitGroups(body, records);
    if (details.ranked) placeSimilarity(body, details.ranked, details.byUnit);
    if (details.comparison) placeSubjectComparison(body, details.comparison);
    if (details.pairs) placePairs(body, details.pairs);
  }
  const marked = details && subject && await markSubjectOnMap(body, records, rcn.polygon, subject.point, cfb, archive, window).catch(() => false);
  const legendAdded = appendRcnMapLegend(body, records, cfb, archive, window,
    { prices: details?.unit !== "none", marker: marked ? { color: MARKER_COLOR, label: subject.label } : undefined });
  if (analysis) appendQualification(xml, body, analysis);
  if (offers) {
    const section = addOffersSection(body, cfb, archive, window);
    appendOfferAnalysis(body, section, offers, rcn);
  } else if (!updated && !noticesRemoved && !legendAdded && !analysis && !details) return base;
  const bytes = utf8.encode(new window.XMLSerializer().serializeToString(xml));
  part.content = bytes;
  part.size = bytes.length;
  return zipWord(cfb, archive);
}

export function demoRcnWord({ records, stats, params, demo = true }, cfb, window) {
  const archive = cfb.utils.cfb_new();
  const add = (path, content) => cfb.utils.cfb_add(archive, path, utf8.encode(content));
  add("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${mime}.main+xml"/></Types>`);
  add("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const { xml, body } = readDocument(`<w:document xmlns:w="${word}"><w:body/></w:document>`, window);
  body.append(
    wordParagraph(xml, "Raport cen transakcyjnych RCN", "title"),
    wordParagraph(xml, demo ? "Dane przykładowe do sprawdzenia raportu." : "Zestawienie transakcji RCN."),
    wordParagraph(xml, "Miejscowość " + (params.city || params.gmina || "—") + (params.street ? " · " + params.street : "") + "."),
    wordParagraph(xml, "Liczba transakcji " + format(records.length) + ". Liczba stawek w statystykach " + format(stats.price_m2_count) + "."),
  );
  const referenceLevel = records.find(({ floor }) => floor != null)?.floor;
  if (referenceLevel != null) body.append(wordParagraph(xml, "Kondygnacja przykładowego lokalu · " + referenceLevel + "."));
  if (records.length) {
    body.append(wordParagraph(xml, "Transakcje w analizie", "heading"));
    for (const row of records) {
      body.append(wordParagraph(xml, [row.date, row.address || row.local_id,
        ...(row.built_unit === "none" ? [format(row.price, " zł")] : [rateLabel(row), format(row.price_m2, " zł/m²")])].filter(Boolean).join(" · ")));
    }
  }
  add(documentPath, new window.XMLSerializer().serializeToString(xml));
  return zipWord(cfb, archive);
}
