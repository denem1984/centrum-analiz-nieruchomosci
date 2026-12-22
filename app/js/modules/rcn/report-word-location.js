import { sharedSubject } from "../../location/shared.js";
import { haversine } from "./records.js";
import { relationships, word } from "./report-word-footer.js";
import { addPng, readImage, removeWithImages } from "./report-word-images.js";

const scoreCaption = /^Rys\. \d+\. Wskaźnik atrakcyjności lokalizacji/;
const locationHeading = /^\d+\. (Charakterystyka gminy|Atrakcyjność lokalizacji) i rozmieszczenie transakcji$/;
const surroundingsStart = /^(Wyposażenie największych miejscowości$|Wybrany obszar |Analiza objęła całą gminę, na którą |Nie udało się uzyskać danych o otoczeniu )/;

// Usługa ocenia otoczenie wskazanego punktu tylko razem z raportem, dlatego dostaje sam punkt
// i trzy fikcyjne transakcje bez położenia. Z odpowiedzi bierzemy wyłącznie ocenę lokalizacji.
export function subjectLocationRequest(location, { layer, land_record_mode, street: searchedStreet }) {
  const subject = sharedSubject(location);
  if (!subject) return null;
  const [lat, lon] = subject.point;
  const street = location.point.role === "street";
  return {
    point: subject.point,
    // Przy wyszukiwaniu po ulicy usługa porównuje nazwy ulic, a nie odległość.
    nearby: !street && !searchedStreet,
    centre: street ? "punktu orientacyjnego wybranej ulicy" : "nieruchomości analizowanej",
    label: street ? "punkt orientacyjny wybranej ulicy" : "nieruchomość analizowana",
    body: {
      records: ["2026-01-01", "2026-01-02", "2026-01-03"].map(date => ({ date, price: 100_000, area: 100, price_m2: 1000, market: "wtorny" })),
      params: { layer, land_record_mode, area_mode: "radius", use_radius: "true", radius_m: "1200", center_lat: String(lat), center_lon: String(lon) },
    },
  };
}

// Usługa przestaje przyznawać punkty za lokalizację od 1,5 km. Nieznane położenie nie może wygrywać z bliskim.
export function withSubjectDistance(records, [lat, lon]) {
  return records.map(record => {
    const at = [record.lat, record.lon].map(value => value == null || value === "" ? NaN : Number(value));
    return { ...record, distance_m: at.every(Number.isFinite) ? Math.round(haversine(lat, lon, ...at)) : 1500 };
  });
}

const text = (node) => node?.localName === "p" ? node.textContent.trim() : "";
const isHeading1 = (node) => node.getElementsByTagNameNS(word, "pStyle")[0]?.getAttributeNS(word, "val") === "Heading1";

// Pasek, podpis, opis i tabela punktów z raportu dla samej nieruchomości.
export function readSubjectLocation(body, cfb, archive, window) {
  const nodes = Array.from(body.children);
  const at = nodes.findIndex(node => scoreCaption.test(text(node)));
  const parts = nodes.slice(at - 1, at + 3);
  if (at < 1 || parts[3]?.localName !== "tbl") return null;
  const image = readImage(cfb, archive, window, parts[0]);
  const summary = nodes.map(text).find(value => /^Atrakcyjność lokalizacji oceniono na /.test(value));
  return image && summary ? { parts, image, summary } : null;
}

export function placeSubjectLocation(body, { parts, image }, cfb, archive, window) {
  const nodes = Array.from(body.children);
  const heading = nodes.findIndex(node => locationHeading.test(text(node)) && isHeading1(node));
  const next = nodes.findIndex((node, index) => index > heading && node.localName === "p" && isHeading1(node));
  if (heading < 0 || next < 0) return false;
  const section = nodes.slice(heading + 1, next);
  const start = section.findIndex((node, index) => surroundingsStart.test(text(node)) || scoreCaption.test(text(section[index + 1])));
  if (start < 0) return false;

  const old = section.slice(start);
  // Pusty akapit oddziela tabelę od następnego rozdziału.
  if (old.at(-1).localName === "p" && !text(old.at(-1))) old.pop();
  const id = "rIdOcenaLokalizacji";
  const added = parts.map(node => body.ownerDocument.importNode(node, true));
  for (const element of added[0].getElementsByTagName("*")) {
    if (element.localName === "blip") element.setAttributeNS(relationships, "r:embed", id);
    if (element.localName === "docPr") element.setAttribute("id", "9002");
  }
  if (text(old[0]) === "Wyposażenie największych miejscowości") {
    const [first, ...rest] = old.shift().getElementsByTagNameNS(word, "t");
    first.textContent = "Otoczenie nieruchomości analizowanej";
    for (const run of rest) run.textContent = "";
  }
  old[0].before(...added);
  removeWithImages(body, old, cfb, archive, window);
  addPng(cfb, archive, window, { id, name: "ocena_lokalizacji.png", bytes: image });
  return true;
}
