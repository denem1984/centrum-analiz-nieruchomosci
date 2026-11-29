import assert from "node:assert/strict";

const documentPath = "word/document.xml";
const typesPath = "[Content_Types].xml";
const relationshipsPath = "word/_rels/document.xml.rels";
const decoder = new TextDecoder("utf-8", { fatal: true });

function parts(archive) {
  return new Map(archive.FullPaths.flatMap((fullPath, index) => {
    const path = fullPath.slice(fullPath.indexOf("/") + 1);
    const item = archive.FileIndex[index];
    return path && item.type === 2 ? [[path, Buffer.from(item.content)]] : [];
  }));
}

function attribute(tag, name) {
  return tag?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

export function checkWordExportParts(before, after, { combined = false } = {}) {
  const original = parts(before);
  const result = parts(after);
  assert.ok(result.has(documentPath), "Brak dokumentu Word.");
  const editable = new Set(combined ? [documentPath, typesPath, relationshipsPath] : [documentPath]);
  const preserved = [...original.keys()].filter(path => !editable.has(path));
  assert.ok(preserved.every(path => result.get(path)?.equals(original.get(path))),
    "Zmieniły się pierwotne style, stopki lub zasoby raportu Word.");

  const added = [...result.keys()].filter(path => !original.has(path));
  if (!combined) {
    assert.deepEqual(added, [], "Standardowy eksport dodał części pakietu Word.");
    return { unchangedArchiveParts: preserved.length };
  }

  const footers = added.filter(path => /^word\/footerOferty\d+\.xml$/.test(path));
  assert.equal(footers.length, 1, "Osobna stopka Ofert nie została dodana do pakietu.");
  const [footerPath] = footers;
  const name = footerPath.slice("word/".length);
  assert.ok(added.every(path => [footerPath, relationshipsPath, "word/_rels/" + name + ".rels"].includes(path)),
    "Dodatek Ofert dodał nieoczekiwane części pakietu Word.");
  assert.ok(result.has(typesPath) && result.has(relationshipsPath), "Brak metadanych stopki Ofert.");

  const types = decoder.decode(result.get(typesPath));
  const footerType = types.match(/<Override\b[^>]*>/g)?.find(tag => attribute(tag, "PartName") === "/" + footerPath);
  assert.equal(attribute(footerType, "ContentType"), "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml");
  const relationships = decoder.decode(result.get(relationshipsPath));
  const relation = relationships.match(/<Relationship\b[^>]*>/g)?.find(tag => attribute(tag, "Target") === name);
  assert.equal(attribute(relation, "Type"), "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer");
  const relationshipId = attribute(relation, "Id");
  assert.ok(relationshipId, "Brak identyfikatora relacji stopki Ofert.");

  const xml = decoder.decode(result.get(documentPath));
  const sections = [...xml.matchAll(/<w:sectPr(?=[\s/>])[^>]*?(?:\/>|>([\s\S]*?)<\/w:sectPr>)/g)];
  assert.ok(sections.length > 1, "Brak odrębnej sekcji dodatku Ofert.");
  const lastSection = sections.at(-1)[1] ?? "";
  const nextPage = lastSection.match(/<w:type\b[^>]*>/)?.[0];
  assert.equal(attribute(nextPage, "w:val"), "nextPage", "Dodatek Ofert nie zaczyna się na nowej stronie.");
  const references = lastSection.match(/<w:footerReference\b[^>]*>/g) ?? [];
  const defaultFooter = references.find(tag => attribute(tag, "w:type") === "default");
  assert.equal(attribute(defaultFooter, "r:id"), relationshipId, "Sekcja Ofert wskazuje inną stopkę.");
  assert.ok(sections.slice(0, -1).every(([, section]) => !section?.includes(`r:id="${relationshipId}"`)),
    "Stopka Ofert została przypisana do części RCN.");

  const footer = decoder.decode(result.get(footerPath));
  assert.ok(footer.includes("Źródło danych: portale ofertowe"), "Brak podpisu źródła w stopce Ofert.");
  assert.ok(!/Rejestr Cen Nieruchomości|geoportal\.gov\.pl/iu.test(footer), "Stopka dodatku nadal wskazuje RCN.");
  assert.ok(/\bPAGE\b/.test(footer) && /\bNUMPAGES\b/.test(footer), "Brak ciągłej numeracji w stopce Ofert.");
  return { unchangedArchiveParts: preserved.length, appendixFooter: footerPath };
}
