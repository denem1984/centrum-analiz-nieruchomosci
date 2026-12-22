// Części planów ogólnych unieważnione rozstrzygnięciem nadzorczym: granice przygotowane z dokumentów,
// opis dla punktu albo działki i styl na mapie.
import { parcelContainsPoint } from "./egib.js";
import { planningRequest } from "./planning-services.js";

const FOLDER = new URL("../../../data/pog/", import.meta.url);
export const CANCELLED_LAYER = "pogCancelled";
export const CANCELLED_LEGEND = "Czerwone ukośne kreskowanie - część planu unieważniona rozstrzygnięciem nadzorczym";
export const CANCELLED_STYLE = Object.freeze({ color: "#c00000", weight: 3, fillColor: "url(#pog-cancelled-hatch)", fillOpacity: 0.8 });

// Wzór jest wewnątrz rysunku, więc trafia razem z nim do PDF.
export function addCancelledHatch(svg) {
  const document = svg.ownerDocument, make = (name, attributes) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const pattern = make("pattern", { id: "pog-cancelled-hatch", width: 10, height: 10, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
  pattern.append(make("line", { x1: 0, y1: 0, x2: 0, y2: 10, stroke: CANCELLED_STYLE.color, "stroke-width": 4 }));
  const defs = make("defs", {});
  defs.append(pattern);
  svg.prepend(defs);
}

const cache = new Map();
// read to readPogZones: plik ma ten sam zapis co kopie stref.
export function cancelledParts(teryt, read, { fetchImpl = globalThis.fetch, signal } = {}) {
  const load = options => planningRequest(new URL("niewazne-" + teryt + ".json", FOLDER).href, options)
    .then(data => { const { features, infill = [] } = read(data); return { features, infill }; });
  if (fetchImpl !== globalThis.fetch) return load({ fetchImpl, signal });
  if (!cache.has(teryt)) {
    // Plik jest wspólny dla mapy, okienka i raportu, więc przerwanie jednego zapytania nie przerywa pozostałych.
    const job = load();
    cache.set(teryt, job);
    job.catch(() => cache.delete(teryt));
  }
  return cache.get(teryt);
}

const areas = parts => [...parts.features.map(({ properties, ...area }) => ({ ...area, name: properties.oznaczenie })),
  ...parts.infill.map(({ oznaczenie, ...area }) => ({ ...area, name: oznaczenie }))];
const near = ([left, bottom, right, top], [west, south, east, north]) => left <= east && right >= west && bottom <= north && top >= south;
const namesAt = (list, { lat, lng }) => list.filter(({ bbox, geometry }) => near(bbox, [lng, lat, lng, lat]) && parcelContainsPoint(geometry, { lat, lng })).map(({ name }) => name);

export function cancelledAtPoint(parts, latlng) {
  const names = [...new Set(namesAt(areas(parts), latlng))];
  return { names, share: names.length ? 1 : 0 };
}

// Udział liczymy na siatce punktów wewnątrz działki, dlatego jest przybliżony.
export function cancelledInParcel(parts, geometry) {
  const points = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).flatMap(polygon => polygon[0]);
  const lngs = points.map(([lng]) => lng), lats = points.map(([, lat]) => lat);
  const [west, south, east, north] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  const list = areas(parts).filter(({ bbox }) => near(bbox, [west, south, east, north]));
  if (!list.length) return { names: [], share: 0 };
  for (const size of [40, 160]) {
    const names = new Set();
    let inside = 0, cancelled = 0;
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      const point = { lng: west + (i + 0.5) * (east - west) / size, lat: south + (j + 0.5) * (north - south) / size };
      if (!parcelContainsPoint(geometry, point)) continue;
      inside++;
      const found = namesAt(list, point);
      if (found.length) cancelled++;
      for (const name of found) names.add(name);
    }
    // Wąska działka zajmuje mało punktów siatki, więc liczymy ją dokładniej.
    if (inside >= 300 || size === 160) return { names: [...names], share: inside ? cancelled / inside : 0 };
  }
}

const described = names => {
  const zones = names.filter(name => !name.endsWith("OUZ")), infill = names.filter(name => name.endsWith("OUZ"));
  return [zones.length && (zones.length > 1 ? "strefy " : "strefa ") + zones.join(", "),
    infill.length && "obszar uzupełnienia zabudowy " + infill.join(", ")].filter(Boolean).join(" i ");
};

export function cancelledHereText({ names, share }, place) {
  if (place === "point") return names.length ? "W tym miejscu unieważniono: " + described(names) + ". Te ustalenia nie obowiązują."
    : "To miejsce leży poza unieważnioną częścią planu.";
  if (!names.length) return "Ta działka leży poza unieważnioną częścią planu.";
  // Granice pochodzą z różnych źródeł, więc bardzo mały udział może wynikać z ich dokładności.
  if (share < 0.01) return "Działka styka się z unieważnioną częścią planu: " + described(names) + ". Sprawdź przebieg granicy na mapie.";
  return (share > 0.98 ? "NIEWAŻNE DLA TEJ DZIAŁKI: " : "NIEWAŻNE DLA CZĘŚCI DZIAŁKI (ok. " + Math.max(1, Math.round(share * 100)) + "%): ")
    + described(names) + ". Te ustalenia nie obowiązują.";
}
