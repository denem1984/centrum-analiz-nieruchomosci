import { formatOfferNumber as format } from "../oferty/results.js";
import { addOffersSection } from "./report-word-footer.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const documentPath = "word/document.xml";
const utf8 = new TextEncoder();
const dateTime = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
const levelLabels = [
  ["1–2 piętro", "Kondygnacje 1–2"],
  ["3–4 piętro", "Kondygnacje 3–4"],
  ["5 piętro i wyżej", "Kondygnacja 5 lub wyższa"],
  ["piętrem, ekspozycją", "kondygnacją, ekspozycją"],
  ["ekspozycji, piętra oraz", "ekspozycji, kondygnacji oraz"],
];

export function offerReportLines(offers, rcn) {
  const { place, totalPrices, unitPrices } = offers;
  const prices = (row, suffix) => (
    "liczba cen " + format(row.count) + ", mediana " + format(row.median, suffix) + ", średnia " + format(row.mean, suffix)
  );
  const lines = [
    "Miejscowość " + place.name + ", SIMC " + place.simc + ", TERC " + place.teryt + ".",
    "Rodzaj nieruchomości " + offers.propertyType + ". Pobranie ofert " + dateTime.format(new Date(offers.at)) + " (czas polski).",
    "Filtry Ofert · promień " + format(offers.radius, " km") + " · " + offers.areaFilter + ".",
    offers.scope === "selected" ? "Zakres analizy ofert · tylko zaznaczone." : "Zakres analizy ofert · wszystkie wyniki.",
    offers.scope === "selected"
      ? "Liczba zaznaczonych ofert " + format(offers.count) + " z " + format(offers.resultCount) + " wyników po usunięciu duplikatów."
      : "Liczba ofert po usunięciu duplikatów " + format(offers.count) + ".",
    "Ceny ofertowe ogółem · " + prices(totalPrices, "\u00a0zł") + ".",
    "Ceny ofertowe za metr kwadratowy · " + prices(unitPrices, "\u00a0zł/m²") + ".",
    "Portale uwzględnione w zapytaniu " + format(offers.sources) + ", niedostępne " + format(offers.failedSources)
      + ", z ograniczonym promieniem " + format(offers.limitedRadiusSources) + ".",
    "Zakres RCN · transakcje " + [rcn.date_from || "bez dolnej daty", rcn.date_to || "bez górnej daty"].join(" – ")
      + (rcn.street ? " · ulica lub opis " + rcn.street : "")
      + (rcn.use_radius === "true" ? " · promień " + rcn.radius_m + " m" : "")
      + (rcn.area_mode === "polygon" ? " · obszar wyznaczony na mapie" : "") + ".",
    "Ceny transakcyjne RCN i ceny ofertowe pochodzą z osobnych prób. Filtry miejscowości, ulicy, okresu i promienia mogą dawać różny zasięg.",
  ];
  if (offers.propertyType !== "mieszkanie") {
    lines.push("Dla tego typu portale filtrują według nazwy. Wyniki mogą obejmować miejscowości o tej samej nazwie.");
  }
  if (offers.demo) lines.unshift("Dane przykładowe do sprawdzenia raportu.");
  return lines;
}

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

export async function prepareRcnWord(base, offers, rcn, cfb, window) {
  const archive = cfb.read(new Uint8Array(await base.arrayBuffer()), { type: "array" });
  const part = cfb.find(archive, "/" + documentPath);
  if (!part?.content) throw new Error("Raport RCN nie zawiera dokumentu Word.");
  const { xml, body } = readDocument(new TextDecoder("utf-8", { fatal: true }).decode(part.content), window);
  const updated = updateLevelLabels(body);
  if (offers) {
    const section = addOffersSection(body, cfb, archive, window);
    const paragraphs = [
      wordParagraph(xml, "Analiza cen ofertowych", "appendix"),
      ...offerReportLines(offers, rcn).map((line) => wordParagraph(xml, line)),
    ];
    for (const paragraph of paragraphs) body.insertBefore(paragraph, section);
  } else if (!updated) return base;
  const bytes = utf8.encode(new window.XMLSerializer().serializeToString(xml));
  part.content = bytes;
  part.size = bytes.length;
  return zipWord(cfb, archive);
}

export function demoRcnWord({ records, stats, params }, cfb, window) {
  const archive = cfb.utils.cfb_new();
  const add = (path, content) => cfb.utils.cfb_add(archive, path, utf8.encode(content));
  add("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${mime}.main+xml"/></Types>`);
  add("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const { xml, body } = readDocument(`<w:document xmlns:w="${word}"><w:body/></w:document>`, window);
  body.append(
    wordParagraph(xml, "Raport cen transakcyjnych RCN", "title"),
    wordParagraph(xml, "Dane przykładowe do sprawdzenia raportu."),
    wordParagraph(xml, "Miejscowość " + (params.city || params.gmina || "—") + (params.street ? " · " + params.street : "") + "."),
    wordParagraph(xml, "Liczba transakcji " + format(records.length) + ". Liczba stawek w statystykach " + format(stats.price_m2_count) + "."),
    wordParagraph(xml, "Mediana ceny transakcyjnej " + format(stats.median_price_m2, "\u00a0zł/m²") + "."),
  );
  const referenceLevel = records.find(({ floor }) => floor != null)?.floor;
  if (referenceLevel != null) body.append(wordParagraph(xml, "Kondygnacja przykładowego lokalu · " + referenceLevel + "."));
  add(documentPath, new window.XMLSerializer().serializeToString(xml));
  return zipWord(cfb, archive);
}
