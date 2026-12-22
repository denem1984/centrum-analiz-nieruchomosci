export const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
const contentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";
const footerType = "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml";
const footerLabel = "Źródło danych: portale ofertowe";
export const relsPath = "word/_rels/document.xml.rels";
export const typesPath = "[Content_Types].xml";
const utf8 = new TextEncoder();
const decode = new TextDecoder("utf-8", { fatal: true });

function child(parent, name) {
  return Array.from(parent?.children ?? []).find(element => element.namespaceURI === word && element.localName === name);
}

export function readPart(cfb, archive, path, window, fallback) {
  const part = cfb.find(archive, "/" + path);
  if (!part?.content && !fallback) return null;
  const xml = new window.DOMParser().parseFromString(part?.content ? decode.decode(part.content) : fallback, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("Nie udało się odczytać części raportu Word.");
  return xml;
}

export function writePart(cfb, archive, path, xml, window) {
  const bytes = utf8.encode(new window.XMLSerializer().serializeToString(xml));
  const part = cfb.find(archive, "/" + path);
  if (part) {
    part.content = bytes;
    part.size = bytes.length;
  } else cfb.utils.cfb_add(archive, path, bytes);
}

function appendixFooter(cfb, archive, section, rels, window) {
  const defaultRef = Array.from(section.children).find(element =>
    element.localName === "footerReference" && element.getAttributeNS(word, "type") === "default");
  const originalRel = Array.from(rels.documentElement.children).find(element =>
    element.getAttribute("Id") === defaultRef?.getAttributeNS(relationships, "id")
    && element.getAttribute("Type") === relationships + "/footer"
    && element.getAttribute("TargetMode") !== "External");
  const originalName = /^(?:\/word\/)?([a-z\d_.-]+\.xml)$/i.exec(originalRel?.getAttribute("Target") ?? "")?.[1];
  const footer = originalName && readPart(cfb, archive, "word/" + originalName, window);
  // The RCN generator stores the caption in one text run, separate from the page fields.
  const caption = footer && Array.from(footer.getElementsByTagNameNS(word, "t"))
    .find(element => /^Źródło(?: danych)?\s*:.*(?:Rejestr Cen Nieruchomości|geoportal\.gov\.pl)/iu.test(element.textContent.trim()));
  if (caption) {
    caption.textContent = footerLabel;
    return { xml: footer, originalName };
  }

  const pageField = (name) => '<w:fldSimple w:instr="' + name + '"><w:r><w:t>1</w:t></w:r></w:fldSimple>';
  const xml = new window.DOMParser().parseFromString(
    '<w:ftr xmlns:w="' + word + '"><w:p><w:r><w:t xml:space="preserve">' + footerLabel + ' · Strona </w:t></w:r>'
    + pageField("PAGE") + '<w:r><w:t xml:space="preserve"> z </w:t></w:r>' + pageField("NUMPAGES") + '</w:p></w:ftr>',
    "application/xml",
  );
  return { xml };
}

function breakBeforeAppendix(body, section) {
  const xml = body.ownerDocument;
  // A separate paragraph keeps Word from changing justification on the last line of the RCN report.
  const boundary = xml.createElementNS(word, "w:p");
  const props = xml.createElementNS(word, "w:pPr");
  const spacing = xml.createElementNS(word, "w:spacing");
  for (const [key, value] of Object.entries({ before: "0", after: "0", line: "1", lineRule: "exact" })) {
    spacing.setAttributeNS(word, "w:" + key, value);
  }
  boundary.append(props);
  body.insertBefore(boundary, section);
  props.append(spacing, section);
}

export function addOffersSection(body, cfb, archive, window) {
  const xml = body.ownerDocument;
  const section = child(body, "sectPr") ?? body.appendChild(xml.createElementNS(word, "w:sectPr"));
  const appendix = section.cloneNode(true);
  const rels = readPart(cfb, archive, relsPath, window, '<Relationships xmlns="' + packageRelationships + '"/>');
  const types = readPart(cfb, archive, typesPath, window);
  if (!types) throw new Error("Raport Word nie zawiera listy typów zawartości.");
  const footer = appendixFooter(cfb, archive, section, rels, window);

  const ids = new Set(Array.from(rels.documentElement.children).map(element => element.getAttribute("Id")));
  let index = 1;
  while (ids.has("rIdFooterOferty" + index) || cfb.find(archive, "/word/footerOferty" + index + ".xml")) index += 1;
  const id = "rIdFooterOferty" + index;
  const name = "footerOferty" + index + ".xml";
  writePart(cfb, archive, "word/" + name, footer.xml, window);
  if (footer.originalName) {
    const originalRels = cfb.find(archive, "/word/_rels/" + footer.originalName + ".rels");
    if (originalRels?.content) cfb.utils.cfb_add(archive, "word/_rels/" + name + ".rels", originalRels.content);
  }

  const relation = rels.createElementNS(packageRelationships, "Relationship");
  relation.setAttribute("Id", id);
  relation.setAttribute("Type", relationships + "/footer");
  relation.setAttribute("Target", name);
  rels.documentElement.append(relation);
  writePart(cfb, archive, relsPath, rels, window);

  const override = types.createElementNS(contentTypes, "Override");
  override.setAttribute("PartName", "/word/" + name);
  override.setAttribute("ContentType", footerType);
  types.documentElement.append(override);
  writePart(cfb, archive, typesPath, types, window);

  for (const element of Array.from(appendix.children)) {
    if (element.localName === "footerReference" || element.localName === "titlePg") element.remove();
  }
  child(appendix, "pgNumType")?.removeAttributeNS(word, "start");
  const afterReferences = Array.from(appendix.children).find(element => element.localName !== "headerReference");
  for (const type of ["default", "even"]) {
    const reference = xml.createElementNS(word, "w:footerReference");
    reference.setAttributeNS(word, "w:type", type);
    reference.setAttributeNS(relationships, "r:id", id);
    appendix.insertBefore(reference, afterReferences ?? null);
  }
  let type = child(appendix, "type");
  if (!type) {
    type = xml.createElementNS(word, "w:type");
    const afterType = Array.from(appendix.children).find(element =>
      !["headerReference", "footerReference", "footnotePr", "endnotePr"].includes(element.localName));
    appendix.insertBefore(type, afterType ?? null);
  }
  type.setAttributeNS(word, "w:val", "nextPage");

  breakBeforeAppendix(body, section);
  body.append(appendix);
  return appendix;
}
