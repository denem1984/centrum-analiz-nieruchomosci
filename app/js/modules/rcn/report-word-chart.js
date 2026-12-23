import { relationships, word } from "./report-word-footer.js";
import { addPng, removeWithImages } from "./report-word-images.js";
import { CHART_HEIGHT, CHART_WIDTH } from "./price-chart.js";

const EMU = 360_000;
const SCALE = 3;
const oldCaption = /^Rys\. \d+\. Zmiana średniej ceny jednostkowej/;
export const trendParagraph = /^(W pierwszej części badanego okresu|Liczba transakcji w czasie jest niewystarczająca|Dynamika cen w badanym okresie nie została).*$/s;

// Ten sam wykres co na ekranie, narysowany w rozmiarze strony raportu.
export function chartImage(Chart, config, document) {
  const canvas = Object.assign(document.createElement("canvas"), { width: CHART_WIDTH, height: CHART_HEIGHT });
  const chart = new Chart(canvas, {
    ...config,
    options: { ...config.options, responsive: false, animation: false, devicePixelRatio: SCALE },
    plugins: [{ id: "tlo", beforeDraw: ({ ctx, width, height }) => {
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } }],
  });
  const data = chart.toBase64Image("image/png").split(",")[1];
  chart.destroy();
  return Uint8Array.from(atob(data), char => char.charCodeAt(0));
}

function pictureNodes(xml, window, id, caption) {
  const cx = 16 * EMU, cy = Math.round(cx * CHART_HEIGHT / CHART_WIDTH);
  const drawing = "http://schemas.openxmlformats.org/drawingml/2006/";
  const parsed = new window.DOMParser().parseFromString(
    `<w:body xmlns:w="${word}" xmlns:r="${relationships}" xmlns:wp="${drawing}wordprocessingDrawing" xmlns:a="${drawing}main" xmlns:pic="${drawing}picture">`
    + '<w:p><w:pPr><w:keepNext/><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>'
    + `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="9001" name="Ceny w czasie"/>`
    + `<a:graphic><a:graphicData uri="${drawing}picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="ceny_w_czasie.png"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
    + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
    + '<w:p><w:pPr><w:spacing w:before="40" w:after="200"/><w:jc w:val="center"/></w:pPr>'
    + '<w:r><w:rPr><w:i/><w:color w:val="5B6577"/><w:sz w:val="17"/></w:rPr><w:t/></w:r></w:p></w:body>', "application/xml");
  parsed.getElementsByTagNameNS(word, "t")[0].textContent = "Rys. 0. " + caption;
  return Array.from(parsed.documentElement.children).map(node => xml.importNode(node, true));
}

export function placePriceChart(body, { image, caption }, cfb, archive, window) {
  const paragraphs = Array.from(body.children).filter(node => node.localName === "p");
  const old = paragraphs.find(node => oldCaption.test(node.textContent.trim()));
  const anchor = old ?? paragraphs.find(node => trendParagraph.test(node.textContent.trim()));
  if (!anchor) throw new Error("Raport RCN ma nieznany układ wykresu cen.");

  const id = "rIdCenyWCzasie";
  const [picture, text] = pictureNodes(body.ownerDocument, window, id, caption);
  anchor.before(picture, text);
  if (old) {
    const unused = picture.previousElementSibling;
    const hasImage = Array.from(unused.getElementsByTagName("*")).some(node => node.localName === "blip");
    removeWithImages(body, hasImage ? [unused, old] : [old], cfb, archive, window);
  }
  addPng(cfb, archive, window, { id, name: "ceny_w_czasie.png", bytes: image });

  let figure = 0;
  for (const node of body.getElementsByTagNameNS(word, "t")) {
    if (/^Rys\. \d+\. /.test(node.textContent)) node.textContent = node.textContent.replace(/\d+/, ++figure);
  }
}
