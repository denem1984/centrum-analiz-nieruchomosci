const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const types = "http://schemas.openxmlformats.org/package/2006/content-types";
const packageRels = "http://schemas.openxmlformats.org/package/2006/relationships";
const documentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const num = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
const escape = value => String(value ?? "—").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const para = (text, style = "") => paragraph('<w:r><w:t xml:space="preserve">' + escape(text) + "</w:t></w:r>", style);
const paragraph = (content, style) => '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : "") + content + "</w:p>";

function table(headers, rows, widths) {
  function row(values, heading) {
    return "<w:tr><w:trPr><w:cantSplit/>" + (heading ? "<w:tblHeader/>" : "") + "</w:trPr>"
      + values.map((value, i) => '<w:tc><w:tcPr><w:tcW w:w="' + widths[i] + '" w:type="dxa"/>'
        + (heading ? '<w:shd w:fill="E7F1F4"/>' : "") + "</w:tcPr>" + para(value) + "</w:tc>").join("") + "</w:tr>";
  }
  return '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'
    + widths.map(value => '<w:gridCol w:w="' + value + '"/>').join("") + "</w:tblGrid>"
    + row(headers, true) + rows.map(values => row(values, false)).join("") + "</w:tbl>";
}

function picture(id, name, width, height) {
  const size = ' cx="' + width + '" cy="' + height + '"';
  return '<w:p><w:r><w:drawing><wp:inline><wp:extent' + size + '/><wp:docPr id="' + id + '" name="' + name + '"/>'
    + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr>'
    + '<pic:blipFill><a:blip r:embed="rIdImage' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
    + '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext' + size + '/></a:xfrm>'
    + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
    + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

const styles = '<w:styles xmlns:w="' + word + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'
  + '<w:sz w:val="20"/><w:lang w:val="pl-PL"/></w:rPr></w:rPrDefault>'
  + '<w:pPrDefault><w:pPr><w:spacing w:after="55"/></w:pPr></w:pPrDefault></w:docDefaults>'
  + [["Title", 36], ["Heading1", 29], ["Heading2", 23]].map(([name, size]) =>
    '<w:style w:type="paragraph" w:styleId="' + name + '"><w:name w:val="' + name + '"/>'
    + '<w:pPr><w:keepNext/><w:spacing w:before="130" w:after="80"/></w:pPr>'
    + '<w:rPr><w:b/><w:color w:val="124858"/><w:sz w:val="' + size + '"/></w:rPr></w:style>').join("")
  + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>'
  + ["top", "left", "bottom", "right", "insideH", "insideV"].map(edge =>
    '<w:' + edge + ' w:val="single" w:sz="4" w:color="CBD9DF"/>').join("")
  + "</w:tblBorders></w:tblPr></w:style></w:styles>";

export function fixtureWord(cfb, records, images) {
  const file = cfb.utils.cfb_new();
  const add = (path, value) => cfb.utils.cfb_add(file, path, Buffer.isBuffer(value) ? value : Buffer.from(value));
  const pkg = (name, inner) => "<" + name + ' xmlns="' + (name === "Types" ? types : packageRels) + '">' + inner + "</" + name + ">";
  const relationship = (id, type, target) => '<Relationship Id="' + id + '" Type="' + rel + "/" + type + '" Target="' + target + '"/>';
  add("[Content_Types].xml", pkg("Types",
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="png" ContentType="image/png"/>'
    + [["document", mime + ".main+xml"], ["styles", documentType + "styles+xml"], ["footer1", documentType + "footer+xml"]]
      .map(([name, type]) => '<Override PartName="/word/' + name + '.xml" ContentType="' + type + '"/>').join("")));
  add("_rels/.rels", pkg("Relationships", relationship("rId1", "officeDocument", "word/document.xml")));
  add("word/_rels/document.xml.rels", pkg("Relationships",
    relationship("rIdStyles", "styles", "styles.xml") + relationship("rIdFooter", "footer", "footer1.xml")
    + relationship("rIdImage1", "image", "media/mapa.png") + relationship("rIdImage2", "image", "media/dynamika.png")));
  add("word/styles.xml", styles);
  add("word/footer1.xml", '<w:ftr xmlns:w="' + word + '">' + paragraph(
    '<w:r><w:t xml:space="preserve">Źródło danych: rejestr cen (fikstura)  ·  </w:t></w:r>'
    + '<w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple>'
    + '<w:r><w:t xml:space="preserve"> / </w:t></w:r>'
    + '<w:fldSimple w:instr="NUMPAGES"><w:r><w:t>1</w:t></w:r></w:fldSimple>') + "</w:ftr>");
  add("word/media/mapa.png", images.map);
  add("word/media/dynamika.png", images.chart);
  const market = records.filter(record => record.market === "pierwotny").length;
  const body = [
    para("Raport cen transakcyjnych RCN", "Title"),
    para("Fikcyjna miejscowość Żółte Łąki. Lokale mieszkalne, okres 2025."),
    para("Charakterystyka próby", "Heading1"),
    table(["Rynek pierwotny", "Rynek wtórny", "Razem"], [[market, records.length - market, records.length]], [3400, 3400, 2400]),
    para("Dynamika cen za m²", "Heading2"), picture(2, "Dynamika cen", 5400000, 1540000),
    paragraph('<w:r><w:br w:type="page"/></w:r>'),
    para("Rozmieszczenie i transakcje", "Heading1"), picture(1, "Mapa transakcji", 5400000, 3085714),
    para("Rys. 1. Rozmieszczenie transakcji przyjętych do analizy"),
    para("Lokale w próbie", "Heading2"),
    table(["Data", "Adres", "Piętro", "Cena (zł)", "Cena/m² (zł)"],
      records.map(item => [item.date, item.address, item.floor, num.format(item.price), num.format(item.price_m2)]),
      [1400, 3700, 1100, 1500, 1500]),
    '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="11906" w:h="16838"/>'
      + '<w:pgMar w:top="1000" w:right="1000" w:bottom="1050" w:left="1000" w:header="350" w:footer="450"/></w:sectPr>',
  ].join("");
  add("word/document.xml", '<w:document xmlns:w="' + word + '" xmlns:r="' + rel + '"'
    + ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
    + ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    + ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>' + body + "</w:body></w:document>");
  return cfb.write(file, { type: "buffer", fileType: "zip", compression: true });
}

export function fixturePictures(records, chartId) {
  const canvas = document.createElement("canvas");
  canvas.width = 980;
  canvas.height = 560;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#eef0de";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#bfdce6";
  ctx.lineWidth = 66;
  ctx.beginPath(); ctx.moveTo(-20, 410); ctx.bezierCurveTo(240, 475, 540, 195, 1010, 275); ctx.stroke();
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = i % 3 ? "#fff" : "#dfd3a9";
    ctx.lineWidth = i % 3 ? 5 : 10;
    ctx.beginPath();
    ctx.moveTo(0, 40 + i * 58); ctx.lineTo(980, i * 55 - 170);
    ctx.moveTo(24 + i * 104, 0); ctx.lineTo(170 + i * 84, 560);
    ctx.stroke();
  }
  const rates = records.map(item => item.price_m2);
  const min = Math.min(...rates), max = Math.max(...rates);
  const colors = ["#2563eb", "#06b6d4", "#facc15", "#dc2626"];
  for (const item of records) {
    const x = 490 + (item.lon - 16.97) * 52000, y = 282 - (item.lat - 51.14) * 39000;
    const bin = Math.min(3, Math.floor((item.price_m2 - min) / (max - min || 1) * 4));
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = colors[bin]; ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.fillStyle = "#19364b";
  ctx.font = "22px sans-serif";
  ctx.fillText("Żółte Łąki • schemat fikcyjny", 25, 525);
  const priceChart = document.querySelector("[data-rcn]").shadowRoot.getElementById(chartId);
  window.Chart.getChart(priceChart).update("none");
  return { map: canvas.toDataURL("image/png").split(",")[1], chart: priceChart.toDataURL("image/png").split(",")[1] };
}
