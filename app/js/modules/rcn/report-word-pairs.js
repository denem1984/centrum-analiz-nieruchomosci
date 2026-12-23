import { pageWidth, paragraph, table } from "./report-word-offers.js";
import { children, textOf } from "./report-word-subject.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const isHeading = node => node.getElementsByTagNameNS(word, "pStyle")[0]?.getAttributeNS(word, "val") === "Heading1";
// Szerokości kolumn są podane w milimetrach strony PDF (178 mm).
const PDF_WIDTH = 178;

// Porównanie parami kończy rozdział o porównaniu z rynkiem, przed wynikiem z rozdziału 7.
export function placePairs(body, { title, prices, plots, corrections, summary, method }) {
  const section = children(body, "sectPr").at(-1), width = pageWidth(section ?? body);
  const headings = children(body, "p").filter(isHeading);
  const anchor = headings.find(node => /^7\. /.test(textOf(node))) ?? headings.find(node => /^Załącznik/.test(textOf(node))) ?? section;
  const fragment = body.ownerDocument.createDocumentFragment();
  const add = ({ headings: names, rows, widths }) => {
    const rest = widths.map(size => Math.round(size / PDF_WIDTH * width));
    table(fragment, [width - rest.reduce((sum, size) => sum + size, 0), ...rest],
      [names, ...rows].map(row => row.map((text, index) => ({ text, align: index ? "right" : "left" }))), { header: true, size: 17 });
    paragraph(fragment, "", { after: 40, size: 8 });
  };
  paragraph(fragment, title, { style: "Heading2", size: 23, color: "1F4E79", bold: true });
  add(prices);
  if (plots) add(plots);
  add(corrections);
  paragraph(fragment, summary, { bold: true });
  paragraph(fragment, method, { size: 18, color: "5B6577" });
  if (anchor) anchor.before(fragment);
  else body.append(fragment);
}
