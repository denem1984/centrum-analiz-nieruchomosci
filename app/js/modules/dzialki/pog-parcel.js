// Wszystkie strefy planu ogólnego na działce i ich udział w jej powierzchni. Granice pochodzą na żywo z tej samej usługi co opis planu.
import { IGEOMAP_POG_BASE, planningRequest, POG_RU_WFS } from "./planning-services.js";
import { planKey, readRuPages } from "./pog-acts.js";
import { pogStatusLayer } from "./planning-pog.js";
import { loadPlanningProjection } from "./planning-projection.js";

export const RU_CRS = "http://www.opengis.net/def/crs/EPSG/0/2180";
// Udział poniżej 1% może wynikać z niedokładności granic, ale na dużej działce to bywa powierzchnia działki budowlanej.
export const EDGE = 0.01;
// Pasek węższy niż 3 m powstaje zwykle na styku dwóch niedokładnych granic, nawet gdy jest długi.
const FRAGMENT = 100, STRIP = 3, TRACE = 0.0005;
export const isFragment = item => item.udzial < EDGE && item.obszar >= FRAGMENT && !(item.szerokosc < STRIP);
export const isEdge = item => item.udzial < EDGE && !isFragment(item);
export const isShown = item => item.udzial > TRACE || item.obszar >= FRAGMENT;
export const squareMetres = area => {
  const step = area >= 10000 ? 100 : area >= 100 ? 10 : 1;
  return "ok. " + Math.max(1, Math.round(area / step) * step).toLocaleString("pl-PL") + " m²";
};
export const percent = share => share > 0.995 ? "cała działka" : "ok. " + Math.max(1, Math.round(share * 100)) + "% działki";

function spans(rings, y) {
  const xs = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      if ((ay > y) !== (by > y)) xs.push(ax + (y - ay) * (bx - ax) / (by - ay));
    }
  }
  xs.sort((a, b) => a - b);
  return xs.flatMap((x, i) => i % 2 || xs[i + 1] === undefined ? [] : [[x, xs[i + 1]]]);
}

export const ringsContain = (rings, [x, y]) => spans(rings, y).some(([a, b]) => a <= x && x <= b);

function united(parts) {
  const result = [];
  for (const [a, b] of parts.sort((p, q) => p[0] - q[0])) {
    const last = result.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else result.push([a, b]);
  }
  return result;
}

function overlap(parts, others) {
  return parts.flatMap(([a, b]) => others.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([from, to]) => to > from));
}
const chords = (parts, areas, y) => parts.length ? overlap(parts, united(areas.flatMap(rings => spans(rings, y)))) : [];
const turned = rings => rings.map(ring => ring.map(([x, y]) => [y, x]));

// Kilka obszarów podanych razem daje udział ich sumy, bez podwójnego liczenia części wspólnej.
// Udział liczony na liniach przecinających działkę: co metr, ale nie mniej niż 400 i nie więcej niż 1600. Otwory i kilka części obsługuje parzystość przecięć.
export function shareCalculator(parcel) {
  const ys = parcel.flat().map(point => point[1]), low = Math.min(...ys), height = Math.max(...ys) - low;
  const count = Math.min(1600, Math.max(400, Math.ceil(height) || 0)), step = height / count;
  const rows = Array.from({ length: count }, (_, i) => low + (i + 0.5) * step).map(y => ({ y, parts: spans(parcel, y) }));
  const total = rows.reduce((sum, { parts }) => sum + parts.reduce((length, [a, b]) => length + b - a, 0), 0);
  if (!(total > 0)) throw new Error("Nieprawidłowa granica działki.");
  const share = (...areas) => {
    let common = 0;
    for (const { y, parts } of rows) for (const [a, b] of chords(parts, areas, y)) common += b - a;
    return common / total;
  };
  // Mały fragment jest mierzony gęściej. Szerokość to średnia z krótszego wymiaru, w poziomie albo w pionie, w każdym miejscu.
  const scan = (areas, visit) => {
    const hits = rows.filter(({ y, parts }) => chords(parts, areas, y).length);
    if (!hits.length) return 0;
    const from = hits[0].y - step, fine = (hits.at(-1).y + step - from) / 400;
    const parcelTurned = turned(parcel), areasTurned = areas.map(turned);
    for (let i = 0; i < 400; i++) {
      const y = from + (i + 0.5) * fine;
      for (const [a, b] of chords(spans(parcel, y), areas, y)) {
        const x = (a + b) / 2, across = chords(spans(parcelTurned, x), areasTurned, x).find(([c, d]) => c <= y && y <= d);
        visit(b - a, Math.min(b - a, across ? across[1] - across[0] : b - a), [x, y]);
      }
    }
    return fine;
  };
  const fragment = areas => {
    let length = 0, weighted = 0;
    const fine = scan(areas, (long, narrow) => { length += long; weighted += long * narrow; });
    return length ? { obszar: length * fine, szerokosc: weighted / length } : {};
  };
  // Punkt w najszerszym miejscu części wspólnej, z dala od granic.
  const middle = (...areas) => {
    let best = null, width = 0;
    scan(areas, (_long, narrow, point) => { if (narrow > width) [best, width] = [point, narrow]; });
    return best;
  };
  const measure = (...areas) => {
    const udzial = share(...areas);
    return { udzial, obszar: udzial * total * step, ...(udzial > 0 && udzial < EDGE ? fragment(areas) : {}) };
  };
  return Object.assign(share, { measure, middle, area: total * step });
}

// Kolejność osi w usługach: północ, wschód.
export function posRings(item) {
  const rings = [...item.matchAll(/<gml:posList\b[^>]*>([^<]*)</g)].map(([, list]) => {
    const values = list.trim().split(/\s+/).map(Number);
    if (values.length < 6 || values.length % 2 || !values.every(Number.isFinite)) throw new Error("Nieprawidłowa granica obszaru.");
    return Array.from({ length: values.length / 2 }, (_, i) => [values[2 * i + 1], values[2 * i]]);
  });
  if (!rings.length) throw new Error("Brak granicy obszaru.");
  return rings;
}

export async function parcelFrame(geometry, loadProjection = loadPlanningProjection) {
  const project = await loadProjection();
  const parcel = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).flat().map(ring => ring.map(point => project(point)));
  const points = parcel.flat(), side = (pick, axis) => pick(...points.map(point => point[axis]));
  return { project, box: [side(Math.min, 0), side(Math.min, 1), side(Math.max, 0), side(Math.max, 1)], share: shareCalculator(parcel) };
}

const quantity = (value, unit) => {
  const number = parseFloat(String(value ?? "").replace(",", "."));
  return Number.isFinite(number) ? number.toLocaleString("pl-PL", { maximumFractionDigits: 2 }) + unit : undefined;
};
export const limits = (height, intensity, built, green) => ({ maksWysokoscZabudowy: quantity(height, " m"), maksNadziemnaIntensywnoscZabudowy: quantity(intensity, ""),
  maksUdzialPowierzchniZabudowy: quantity(built, "%"), minUdzialPowierzchniBiologicznieCzynnej: quantity(green, "%") });

const UNITS = { maksWysokoscZabudowy: " m", maksNadziemnaIntensywnoscZabudowy: "", maksUdzialPowierzchniZabudowy: "%", minUdzialPowierzchniBiologicznieCzynnej: "%" };
// Źródła piszą „15m”, „15.0” albo „15 m”. Zapis inny niż sama liczba z jednostką zostaje bez zmian.
export function limitText(key, value) {
  const written = String(value ?? "").trim();
  return /^\d+(?:[.,]\d+)?\s*(?:m|%)?$/i.test(written) ? quantity(written, UNITS[key]) : written;
}

// Rejestr i iGeoMap używają tych samych nazw pól, różnią się wielkością liter i zapisem słowników. 
export function parsePogAreas(xml) {
  const returned = Number(/<wfs:FeatureCollection\b[^>]*\bnumberReturned="(\d+)"/.exec(xml)?.[1]);
  const items = [...xml.matchAll(/<wfs:member\b[^>]*>([\s\S]*?)<\/wfs:member>/g)].map(([, item]) => {
    const get = name => item.match(new RegExp("<[\\w-]+:" + name + "(?:\\s[^>]*)?>([^<]*)<", "i"))?.[1].trim() || undefined;
    const link = (name, attribute) => item.match(new RegExp("<[\\w-]+:" + name + "\\s[^>]*xlink:" + attribute + "=\"([^\"]*)\"", "i"))?.[1];
    const titles = name => [...item.matchAll(new RegExp("<[\\w-]+:" + name + "\\s[^>]*xlink:title=\"([^\"]*)\"", "gi"))].map(match => match[1]).join(", ") || get(name + "_title");
    const rings = posRings(item), tytul = get("tytul");
    return { ...(tytul ? { act: { tytul, status: link("status", "title"), wersjaOd: get("obowiazujeOd") } } : {}), profilPodstawowy: titles("profilPodstawowy"), profilDodatkowy: titles("profilDodatkowy"), oznaczenie: get("oznaczenie"), nazwa: link("nazwa", "title") ?? get("nazwa_title"), layerId: pogStatusLayer(link("status", "href") ?? get("status_href")),
      plan: link("plan", "href"), id: item.match(/gml:id="([^"]*-POG_[^"]*)"/)?.[1] ?? get("id"), ended: Boolean(get("koniecWersjiObiektu")), rings,
      ...limits(get("maksWysokoscZabudowy"), get("maksNadziemnaIntensywnoscZabudowy"), get("maksUdzialPowierzchniZabudowy"), get("minUdzialPowierzchniBiologicznieCzynnej")) };
  });
  if (items.length !== returned) throw new Error("Niepełna odpowiedź usługi z granicami stref.");
  return items;
}

// Jedna odpowiedź usługi służy wszystkim statusom, opisowi punktu i udziałom stref.
export function readAreas(url, { requests, ...options }) {
  if (!requests.has(url)) requests.set(url, readRuPages(url, options).then(pages => pages.flatMap(parsePogAreas)));
  return requests.get(url);
}

export function parseCityAreas(data) {
  if (!Array.isArray(data?.features) || data.exceededTransferLimit) throw new Error("Niepełna odpowiedź usługi miasta.");
  return data.features.map(({ attributes: a, geometry }) => ({ oznaczenie: a.OZNACZENIE, nazwa: a.NAZWA, profilPodstawowy: a.PROFILPODS, profilDodatkowy: a.PROFILDODA, layerId: pogStatusLayer(a.STATUS), ended: Boolean(a.KONIECWERS),
    rings: geometry.rings, ...limits(a.MAKSWYSOKO, a.MAKSNADZIE, a.MAKSUDZIAL, a.MINUDZIALP) }));
}

export function buildPogAreaUrl(service, type, [west, south, east, north], teryt) {
  if (![west, south, east, north].every(Number.isFinite)) throw new TypeError("Nieprawidłowy zasięg działki.");
  const box = values => values.map(value => value.toFixed(2)).join(",");
  if (service.query) return service.query[type] + "?" + new URLSearchParams({ f: "json", geometry: box([west, south, east, north]), geometryType: "esriGeometryEnvelope",
    inSR: "2180", outSR: "2180", spatialRel: "esriSpatialRelIntersects", outFields: "*", returnGeometry: "true" });
  const ru = service === "ru";
  if (!ru && !/^\d{6}$/.test(teryt ?? "")) throw new TypeError("Wymagany jest sześciocyfrowy kod gminy.");
  return (ru ? POG_RU_WFS : IGEOMAP_POG_BASE + teryt) + "?" + new URLSearchParams({ SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature",
    TYPENAMES: (ru ? "app-pog:" : "ms:app.") + type, ...(ru ? { SRSNAME: RU_CRS } : {}),
    BBOX: box([south, west, north, east]) + "," + (ru ? RU_CRS : "urn:ogc:def:crs:EPSG::2180") });
}

// Zwraca funkcję dla jednej działki, żeby trzy statusy z Rejestru korzystały z jednej odpowiedzi.
export function parcelPogAreas({ geometry, teryt, signal, fetchImpl, retryDelay, loadProjection, requests = new Map() }) {
  let prepared;
  return async (result, layerId) => {
    const service = result.city ?? result.service;
    if (!service || result.city && !result.city.query) return null;
    const { box, share } = await (prepared ??= parcelFrame(geometry, loadProjection));
    signal?.throwIfAborted();
    const key = planKey(result.plan?.id);
    const read = async type => {
      const url = buildPogAreaUrl(service, type, box, teryt);
      if (service.query && !requests.has(url)) requests.set(url, planningRequest(url, { signal, fetchImpl, retryDelay }).then(parseCityAreas));
      const found = (await readAreas(url, { requests, signal, fetchImpl, retryDelay })).filter(item => item.oznaczenie && !item.ended && item.layerId === layerId
        // Na granicy gmin Rejestr zwraca też strefy sąsiedniego planu.
        && (service !== "ru" || !item.plan || (key ? (item.plan + "/").includes("/" + key + "/") : !teryt || item.plan.includes("/" + teryt + "-POG/"))));
      return found.map(({ rings, layerId: _layer, plan: _plan, id: _id, ended: _ended, ...item }) => ({ ...item, ...share.measure(rings) })).filter(isShown).sort((a, b) => b.udzial - a.udzial);
    };
    const [zones, infill] = await Promise.all([read("StrefaPlanistyczna"), read("ObszarUzupelnieniaZabudowy").catch(() => null)]);
    return zones.length ? { zones, infill } : null;
  };
}
