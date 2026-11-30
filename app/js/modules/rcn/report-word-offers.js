import { formatOfferNumber as format, offerCount } from "../oferty/results.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const dateTime = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
const ink = "111828";
const blue = "1F4E79";
const pale = "F3F6FA";
const muted = "5B6577";

function add(parent, name, attrs = {}) {
  const node = parent.ownerDocument.createElementNS(word, "w:" + name);
  for (const [key, value] of Object.entries(attrs)) node.setAttributeNS(word, "w:" + key, String(value));
  parent.append(node);
  return node;
}

function paragraph(parent, text, { style, align, bold, size = 20, color = ink, after = 70 } = {}) {
  const node = add(parent, "p");
  const props = add(node, "pPr");
  if (style) {
    add(props, "pStyle", { val: style });
    add(props, "keepNext");
  }
  add(props, "spacing", { after });
  if (align) add(props, "jc", { val: align });
  const run = add(node, "r");
  const runProps = add(run, "rPr");
  add(runProps, "rFonts", { ascii: "Calibri", hAnsi: "Calibri" });
  if (bold) add(runProps, "b");
  add(runProps, "color", { val: color });
  add(runProps, "sz", { val: size });
  add(run, "t").textContent = String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
}

function table(parent, widths, rows, { header = false, chart = false } = {}) {
  const node = add(parent, "tbl");
  const props = add(node, "tblPr");
  add(props, "tblW", { w: widths.reduce((sum, width) => sum + width), type: "dxa" });
  const borders = add(props, "tblBorders");
  add(borders, "insideH", { val: "single", sz: chart ? 10 : 4, color: chart ? "FFFFFF" : "E3EAF4" });
  add(props, "tblLayout", { type: "fixed" });
  const margins = add(props, "tblCellMar");
  for (const [name, w] of Object.entries({ top: chart ? 8 : 50, left: 115, bottom: chart ? 8 : 50, right: 115 })) {
    add(margins, name, { w, type: "dxa" });
  }
  const grid = add(node, "tblGrid");
  for (const width of widths) add(grid, "gridCol", { w: width });
  for (const [index, cells] of rows.entries()) {
    const title = header && index === 0;
    const row = add(node, "tr");
    const rowProps = add(row, "trPr");
    add(rowProps, "cantSplit");
    if (title) add(rowProps, "tblHeader");
    let column = 0;
    for (const { text = "", span = 1, fill = title ? ink : index % 2 ? pale : "F8FAFD", bold, align } of cells) {
      const cell = add(row, "tc");
      const cellProps = add(cell, "tcPr");
      const width = widths.slice(column, column + span).reduce((sum, w) => sum + w, 0);
      add(cellProps, "tcW", { w: width, type: "dxa" });
      if (span > 1) add(cellProps, "gridSpan", { val: span });
      add(cellProps, "shd", { val: "clear", color: "auto", fill });
      paragraph(cell, text, { bold: title || bold, color: title ? "FFFFFF" : ink, align, size: chart ? 18 : 20, after: 0 });
      column += span;
    }
  }
}

export function offerReportContent(offers, rcn) {
  const { place } = offers;
  const selected = offers.scope === "selected";
  const context = [
    ["Miejscowość", place.name + " · SIMC " + place.simc + " · TERC " + place.teryt],
    ["Typ i data pobrania", offers.propertyType + " · " + dateTime.format(new Date(offers.at)) + " (czas polski)"],
    ["Filtry Ofert", "promień " + format(offers.radius, " km") + " · " + offers.areaFilter],
    ["Próba", selected
      ? "Tylko zaznaczone · " + format(offers.count) + " z " + format(offers.resultCount) + " wyników po usunięciu duplikatów"
      : "Wszystkie wyniki · " + offerCount(offers.count) + " po usunięciu duplikatów"],
  ];
  const prices = [
    ["Cena całkowita (zł)", offers.totalPrices],
    ["Cena za m² (zł/m²)", offers.unitPrices],
  ].map(([label, values]) => [label, ...[values.count, values.median, values.mean].map(value => format(value))]);
  const notes = [
    "Portale w zapytaniu " + format(offers.sources) + " · niedostępne " + format(offers.failedSources)
      + " · z ograniczonym promieniem " + format(offers.limitedRadiusSources) + ".",
    "Zakres RCN · transakcje " + [rcn.date_from || "bez dolnej daty", rcn.date_to || "bez górnej daty"].join(" – ")
      + (rcn.street ? " · ulica lub opis " + rcn.street : "")
      + (rcn.use_radius === "true" ? " · promień " + rcn.radius_m + " m" : "")
      + (rcn.area_mode === "polygon" ? " · obszar wyznaczony na mapie" : "") + ".",
    "Ceny transakcyjne RCN i ceny ofertowe pochodzą z osobnych prób. Filtry miejscowości, ulicy, okresu i promienia mogą dawać różny zasięg.",
  ];
  if (offers.propertyType !== "mieszkanie") {
    notes.push("Dla tego typu portale filtrują według nazwy miejscowości. Sprawdź, czy wyniki dotyczą wybranej lokalizacji.");
  }
  return { context, prices, notes };
}

function chart(parent, rows, width) {
  if (!rows?.length) {
    paragraph(parent, "Brak cen do przedstawienia na wykresie.", { size: 18, color: muted });
    return;
  }
  const slots = 32;
  const labels = Math.round(width * 0.28);
  const counts = Math.round(width * 0.12);
  const barWidth = Math.floor((width - labels - counts) / slots);
  const peak = Math.max(...rows.map(row => row.count));
  const data = rows.map(({ lower, upper, count }) => {
    const filled = count ? Math.max(1, Math.round(slots * count / peak)) : 0;
    return [
      { text: lower === upper ? format(lower) : format(lower) + "–" + format(upper), fill: "FFFFFF" },
      ...(filled ? [{ span: filled, fill: blue }] : []),
      ...(filled < slots ? [{ span: slots - filled, fill: pale }] : []),
      { text: format(count), fill: "FFFFFF", align: "right", bold: true },
    ];
  });
  table(parent, [labels, ...Array(slots).fill(barWidth), counts], [
    [{ text: "Przedział" }, { text: "Liczba ofert", span: slots }, {}],
    ...data,
  ], { header: true, chart: true });
}

export function appendOfferAnalysis(body, section, offers, rcn) {
  const fragment = body.ownerDocument.createDocumentFragment();
  const page = section.getElementsByTagNameNS(word, "pgSz")[0];
  const margin = section.getElementsByTagNameNS(word, "pgMar")[0];
  const width = (Number(page?.getAttributeNS(word, "w")) || 12240)
    - (Number(margin?.getAttributeNS(word, "left")) || 1440)
    - (Number(margin?.getAttributeNS(word, "right")) || 1440);
  const heading = (text) => paragraph(fragment, text, { style: "Heading2", size: 23, color: blue, bold: true });
  const note = (text) => paragraph(fragment, text, { size: 18, color: muted, after: 55 });
  const { context, prices, notes } = offerReportContent(offers, rcn);

  paragraph(fragment, "Analiza cen ofertowych", { style: "Heading1", size: 28, bold: true });
  if (offers.demo) note("Dane przykładowe do sprawdzenia raportu.");
  const labels = Math.round(width * 0.24);
  table(fragment, [labels, width - labels], context.map(([label, text]) => [{ text: label, bold: true }, { text }]));

  heading("Statystyki cen ofertowych");
  const measure = Math.round(width * 0.34), sample = Math.round(width * 0.18);
  const value = Math.floor((width - measure - sample) / 2);
  table(fragment, [measure, sample, value, width - measure - sample - value], [
    ["Miara", "Liczba cen", "Mediana", "Średnia"],
    ...prices,
  ].map(row => row.map((text, index) => ({ text, align: index ? "right" : "left" }))), { header: true });

  heading("Rozkład cen całkowitych w zł");
  chart(fragment, offers.priceBands?.total, width);
  heading("Rozkład cen za m² w zł");
  chart(fragment, offers.priceBands?.unit, width);
  if (offers.priceBands?.total.length > 1 || offers.priceBands?.unit.length > 1) {
    note("Dolna granica należy do przedziału. Ostatni przedział obejmuje również górną granicę.");
  }
  heading("Zakres porównania");
  notes.forEach(note);
  body.insertBefore(fragment, section);
}
