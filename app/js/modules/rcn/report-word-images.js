import { packageRelationships, readPart, relationships, relsPath, typesPath, writePart } from "./report-word-footer.js";

const blips = (node) => Array.from(node.getElementsByTagName("*")).filter(element => element.localName === "blip");
const relationOf = (rels, id) => Array.from(rels.documentElement.children).find(element => element.getAttribute("Id") === id);

export function readImage(cfb, archive, window, node) {
  const rels = readPart(cfb, archive, relsPath, window);
  const id = blips(node)[0]?.getAttributeNS(relationships, "embed");
  const target = id && rels && relationOf(rels, id)?.getAttribute("Target");
  return target ? cfb.find(archive, "/word/" + target)?.content ?? null : null;
}

export function addPng(cfb, archive, window, { id, name, bytes }) {
  const rels = readPart(cfb, archive, relsPath, window), types = readPart(cfb, archive, typesPath, window);
  if (!rels || !types) throw new Error("Raport RCN ma nieznany układ obrazów.");
  const relation = rels.createElementNS(packageRelationships, "Relationship");
  for (const [key, value] of Object.entries({ Id: id, Type: relationships + "/image", Target: "media/" + name })) relation.setAttribute(key, value);
  rels.documentElement.append(relation);
  writePart(cfb, archive, relsPath, rels, window);
  cfb.utils.cfb_add(archive, "word/media/" + name, bytes);
  if (!Array.from(types.documentElement.children).some(node => node.getAttribute("Extension")?.toLowerCase() === "png")) {
    const png = types.createElementNS(types.documentElement.namespaceURI, "Default");
    png.setAttribute("Extension", "png");
    png.setAttribute("ContentType", "image/png");
    types.documentElement.prepend(png);
    writePart(cfb, archive, typesPath, types, window);
  }
}

// Usuwa węzły razem z plikami obrazów, których nie używa już reszta raportu.
export function removeWithImages(body, nodes, cfb, archive, window) {
  const ids = new Set(nodes.flatMap(node => blips(node).map(blip => blip.getAttributeNS(relationships, "embed"))));
  for (const node of nodes) node.remove();
  for (const blip of blips(body)) ids.delete(blip.getAttributeNS(relationships, "embed"));
  if (!ids.size) return;
  const rels = readPart(cfb, archive, relsPath, window);
  for (const id of ids) {
    const relation = relationOf(rels, id);
    if (!relation) continue;
    cfb.utils.cfb_del(archive, "/word/" + relation.getAttribute("Target"));
    relation.remove();
  }
  writePart(cfb, archive, relsPath, rels, window);
}
