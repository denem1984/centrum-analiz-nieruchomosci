const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
const documentRels = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRels = "http://schemas.openxmlformats.org/package/2006/relationships";
const numbers = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });

function mapType(picture, relationships, cfb, archive) {
  const embed = picture?.getElementsByTagNameNS(drawing, "blip")[0]?.getAttributeNS(documentRels, "embed");
  if (!embed) return null;
  const target = relationships.find((item) => item.getAttribute("Id") === embed)?.getAttribute("Target");
  if (!/^media\/[\w.-]+\.png$/i.test(target ?? "")) return null;
  const png = cfb.find(archive, "/word/" + target)?.content;
  if (!png || png.length < 24) return null;
  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(12) !== 0x49484452) return null;
  // The RCN generator uses distinct image sizes for the OSM map and the schematic.
  const width = header.getUint32(16), height = header.getUint32(20);
  if (width === 980 && height === 560) return "osm";
  if (width === 1200 && height === 700) return "schematic";
  return null;
}

function numericValue(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return NaN;
}

function legendRows(records, type) {
  let low = Infinity, high = -Infinity;
  let missing = false;
  for (const record of records) {
    const lat = numericValue(record.lat), lon = numericValue(record.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (type === "schematic" && (lat < 48 || lat > 56.5 || lon < 13 || lon > 26.5)) continue;
    const price = numericValue(record.price_m2);
    if (!Number.isFinite(price)) { missing = true; continue; }
    low = Math.min(low, price);
    high = Math.max(high, price);
  }
  const schematic = type === "schematic";
  const missingColor = schematic ? "465A78" : "7C3AED";
  if (low === Infinity) return [[missingColor, "Brak stawki"]];
  if (low === high) {
    const label = numbers.format(low) + " (jedyna stawka na mapie)";
    if (!schematic) return [[missingColor, label + (missing ? " · ten sam kolor dla braku stawki" : "")]];
    return missing ? [["286EBE", label], [missingColor, "Brak stawki"]] : [["286EBE", label]];
  }
  // These are the stops in main.py of the reference RCN generator.
  const stops = schematic ? [[0, "286EBE"], [0.5, "895C7D"], [1, "EB4B3C"]]
    : [[0, "2563EB"], [0.35, "06B6D4"], [0.65, "FACC15"], [1, "DC2626"]];
  const rows = stops.map(([position, color]) => [color, numbers.format(low + (high - low) * position)]);
  if (missing) rows.push([missingColor, "Brak stawki"]);
  return rows;
}

export function appendRcnMapLegend(body, records, cfb, archive, window) {
  if (!records?.length) return false;
  const caption = Array.from(body.children).find((node) => node.localName === "p"
    && /^Rys\. \d+\. Rozmieszczenie transakcji przyjętych do analizy$/.test(node.textContent.trim()));
  if (!caption || caption.nextElementSibling?.textContent.startsWith("Cena transakcyjna za m²")) return false;
  const picture = caption.previousElementSibling;
  const part = cfb.find(archive, "/word/_rels/document.xml.rels");
  if (!part?.content) return false;
  const rels = new window.DOMParser().parseFromString(new TextDecoder().decode(part.content), "application/xml");
  const type = mapType(picture, Array.from(rels.getElementsByTagNameNS(packageRels, "Relationship")), cfb, archive);
  if (!type) return false;

  const element = (name) => body.ownerDocument.createElementNS(word, "w:" + name);
  const attribute = (node, name, value) => node.setAttributeNS(word, "w:" + name, value);
  for (const p of [picture, caption]) {
    let props = p.firstElementChild;
    if (props?.localName !== "pPr") {
      props = element("pPr");
      p.prepend(props);
    }
    if (!props.getElementsByTagNameNS(word, "keepNext").length) {
      const first = props.firstElementChild;
      props.insertBefore(element("keepNext"), first?.localName === "pStyle" ? first.nextSibling : props.firstChild);
    }
  }

  const legend = element("p");
  const props = element("pPr");
  const spacing = element("spacing");
  attribute(spacing, "before", "40");
  attribute(spacing, "after", "100");
  props.append(element("keepLines"), spacing);
  legend.append(props);
  function run(value, { color = "263746", bold = false } = {}) {
    const item = element("r");
    const style = element("rPr");
    const ink = element("color");
    const size = element("sz");
    if (bold) style.append(element("b"));
    attribute(ink, "val", color);
    attribute(size, "val", "20");
    style.append(ink, size);
    const text = element("t");
    text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
    text.textContent = value;
    item.append(style, text);
    legend.append(item);
  }
  run("Cena transakcyjna za m² [zł]  ", { bold: true });
  for (const [color, label] of legendRows(records, type)) {
    run("●", { color });
    run("\u00a0" + label + "   ");
  }
  caption.after(legend);
  return true;
}
