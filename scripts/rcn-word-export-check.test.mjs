import assert from "node:assert/strict";
import test from "node:test";
import { checkWordExportParts } from "./rcn-word-export-check.mjs";

function archive(entries) {
  return {
    FullPaths: Object.keys(entries).map(path => "Root Entry/" + path),
    FileIndex: Object.values(entries).map(value => ({ type: 2, content: Buffer.from(value) })),
  };
}

const base = {
  "word/document.xml": '<w:body><w:sectPr><w:footerReference w:type="default" r:id="rId1"/></w:sectPr></w:body>',
  "word/footer1.xml": "Oryginalna stopka RCN",
  "word/styles.xml": "Oryginalne style",
};

const combined = {
  ...base,
  "word/document.xml": base["word/document.xml"].replace("</w:body>",
    '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooterOferty1"/><w:type w:val="nextPage"/></w:sectPr></w:body>'),
  "[Content_Types].xml": '<Types><Override PartName="/word/footerOferty1.xml"'
    + ' ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>',
  "word/_rels/document.xml.rels": '<Relationships><Relationship Id="rIdFooterOferty1" Target="footerOferty1.xml"'
    + ' Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer"/></Relationships>',
  "word/footerOferty1.xml": "<w:ftr><w:t>Źródło danych: portale ofertowe</w:t><w:instrText> PAGE </w:instrText>"
    + "<w:instrText> NUMPAGES </w:instrText></w:ftr>",
};

test("raport standardowy chroni wszystkie części pakietu poza treścią", () => {
  assert.deepEqual(checkWordExportParts(archive(base), archive({ ...base, "word/document.xml": "<w:body/>" })),
    { unchangedArchiveParts: 2 });
  assert.throws(() => checkWordExportParts(archive(base), archive(combined)), /Standardowy eksport dodał/);
});

test("raport z Ofertami musi zachować stopkę RCN i przypisać nową stopkę tylko do dodatku", () => {
  // The original document already has a content types table in a real OOXML package.
  const source = archive({ ...base, "[Content_Types].xml": "<Types/>" });
  const check = entries => checkWordExportParts(source, archive(entries), { combined: true });
  const expected = { unchangedArchiveParts: 2, appendixFooter: "word/footerOferty1.xml" };
  assert.deepEqual(check(combined), expected);
  assert.deepEqual(check({
    ...combined,
    "word/document.xml": combined["word/document.xml"].replace(
      '<w:sectPr><w:footerReference w:type="default" r:id="rId1"/></w:sectPr>', "<w:sectPr/>"),
  }), expected);
  assert.throws(() => check({ ...combined, "word/footer1.xml": "Błędnie zmieniona stopka RCN" }), /pierwotne style, stopki/);
  assert.throws(() => check({
    ...combined,
    "word/document.xml": combined["word/document.xml"].replace('r:id="rIdFooterOferty1"', 'r:id="rId1"'),
  }), /wskazuje inną stopkę/);
});
