// Rysunek planu z pliku wskazanego w Rejestrze Urbanistycznym, gdy nie wydała go usługa krajowa ani gmina.
import { BACKENDS } from "../../config.js";
import { planningCommune } from "./mpzp-local-sources.js";
import { buildPlanAreaUrl, parsePlanAreas, readRegister } from "./mpzp-parcel.js";
import { plainText } from "./mpzp-point-info.js";
import { MPZP_RU_WFS, safePlanningHref } from "./planning-services.js";
import { readRuPages } from "./pog-acts.js";
import { EDGE, parcelFrame } from "./pog-parcel.js";
import { openTiff, UnsupportedTiff } from "./tiff.js";

const RADIUS = 6378137, RAD = Math.PI / 180;
const DRAWING_ID = /\/RysunekAktuPlanowaniaPrzestrzennego\/(PL\.ZIPPZP\.\d+\/\d{6}-MPZP\/[^"\s,]+)$/;
// Rejestr oddaje najwyżej 10 obiektów naraz. Plan z kilkudziesięcioma arkuszami nie może wysłać dziesiątek zapytań do gminy.
const BATCH = 10, MAX_IDS = 40, MAX_OPENED = 12, PARALLEL = 4;

// Układy, w których gminy zapisują rysunki: cztery strefy układu 2000 i układ 1992.
const ZONES = { 2176: [15, 0.999923, 5500000, 0], 2177: [18, 0.999923, 6500000, 0], 2178: [21, 0.999923, 7500000, 0], 2179: [24, 0.999923, 8500000, 0], 2180: [19, 0.9993, 500000, -5300000] };
export function toGrid([lng, lat], epsg) {
  const [meridian, k, east, north] = ZONES[epsg], f = 1 / 298.257222101, e2 = f * (2 - f), second = e2 / (1 - e2);
  const p = lat * RAD, cos = Math.cos(p), a = (lng - meridian) * RAD * cos, n = RADIUS / Math.sqrt(1 - e2 * Math.sin(p) ** 2), t = Math.tan(p) ** 2, c = second * cos ** 2;
  const m = RADIUS * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
  return [east + k * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t ** 2 + 72 * c - 58 * second) * a ** 5 / 120),
    north + k * (m + n * Math.tan(p) * (a ** 2 / 2 + (5 - t + 9 * c + 4 * c ** 2) * a ** 4 / 24 + (61 - 58 * t + t ** 2 + 600 * c - 330 * second) * a ** 6 / 720))];
}

export function drawingIds(member) {
  return [...member.matchAll(/<app-mpzp:rysunek\s[^>]*xlink:href="([^"]*)"/g)].map(([, href]) => DRAWING_ID.exec(plainText(href))?.[1].replaceAll("/", "_")).filter(Boolean);
}

export function parseDrawings(xml) {
  return [...xml.matchAll(/<app-mpzp:RysunekAktuPlanowaniaPrzestrzennego\b[^>]*gml:id="([^"]+)"[^>]*>([\s\S]*?)<\/app-mpzp:RysunekAktuPlanowaniaPrzestrzennego>/g)].map(([, id, item]) => {
    const get = name => plainText(new RegExp("<app-mpzp:" + name + "\\b[^>]*>([^<]*)<").exec(item)?.[1] ?? "").trim();
    return { id: plainText(id), href: get("lacze"), epsg: Number(/(\d+)\s*$/.exec(get("ukladOdniesieniaPrzestrzennego"))?.[1]) };
  }).filter(({ href }) => href);
}

// Zwraca rysunki planów obowiązujących na działce. Najpierw plan tej gminy, a z kilku planów mniejszy, bo zmiana planu obejmuje jego część.
export async function planFiles({ geometry, parcelId, signal, fetchImpl, loadProjection }) {
  const options = { signal, fetchImpl }, code = parcelId ? planningCommune(parcelId.slice(0, 6)) : null;
  const { box, share } = await parcelFrame(geometry, loadProjection);
  const { pages } = await readRegister(buildPlanAreaUrl(box), options);
  const plans = pages.flatMap(xml => [...xml.matchAll(/<wfs:member\b[^>]*>[\s\S]*?<\/wfs:member>/g)]).flatMap(([member]) => {
    const [plan] = parsePlanAreas(member), ids = drawingIds(member);
    if (!plan || plan.ended || plan.etap || !ids.length || share.measure(plan.rings).udzial < EDGE) return [];
    const points = plan.rings.flat(), side = axis => Math.max(...points.map(point => point[axis])) - Math.min(...points.map(point => point[axis]));
    return [{ ids, foreign: Boolean(code && plan.commune && plan.commune !== code), size: side(0) * side(1) }];
  }).sort((a, b) => a.foreign - b.foreign || a.size - b.size);
  const ids = [...new Set(plans.flatMap(plan => plan.ids))].slice(0, MAX_IDS), found = new Map();
  for (let i = 0; i < ids.length; i += BATCH) {
    const url = MPZP_RU_WFS + "?" + new URLSearchParams({ SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: "app-mpzp:RysunekAktuPlanowaniaPrzestrzennego", RESOURCEID: ids.slice(i, i + BATCH).join(",") });
    for (const file of (await readRuPages(url, options)).flatMap(parseDrawings)) found.set(file.id, file);
  }
  return ids.map(id => found.get(id)).filter(Boolean);
}

export const fileUrl = (id, start, length) => BACKENDS.Dzialki.baseUrl + "/api/mpzp-rysunek?" + new URLSearchParams({ id, od: String(start), ile: String(length) });

// Serwer, który nie umie podać fragmentu, oddaje cały plik. Wtedy dalsze odczyty idą z pamięci.
function fileReader(id, request, onReached) {
  const PART = 8 * 1024 * 1024;
  let whole = null;
  async function part(start, length) {
    const { signal, fetchImpl = globalThis.fetch } = request, response = await fetchImpl(fileUrl(id, start, length), { method: "GET", signal });
    // 413: plik istnieje, ale jest za duży na wycinek.
    if (response.ok || response.status === 413) onReached();
    if (response.status === 416) return new Uint8Array();
    if (response.status === 413) throw new UnsupportedTiff("Za duży plik rysunku.");
    if (!response.ok) throw new Error("Serwer gminy nie wydał rysunku.");
    if (response.status === 206) return new Uint8Array(await response.arrayBuffer());
    // Pobieranie całego pliku ma sens tylko dla rysunku TIFF, więc o reszcie decyduje jego początek.
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    for (let next; !(next = await reader.read()).done;) {
      chunks.push(next.value);
      size += next.value.length;
      if (size >= 4 && chunks.length === 1 && !/^(?:II\*\0|MM\0\*)/.test(String.fromCharCode(...next.value.subarray(0, 4)))) { void reader.cancel().catch(() => {}); throw new UnsupportedTiff("Rysunek w innym formacie."); }
    }
    whole = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { whole.set(chunk, at); at += chunk.length; }
    return whole.subarray(start, start + length);
  }
  return async (start, length) => {
    request.signal?.throwIfAborted();
    if (whole) return whole.subarray(start, start + length);
    if (length <= PART) return part(start, length);
    const all = new Uint8Array(length);
    let at = 0;
    while (at < length) {
      const next = await part(start + at, Math.min(PART, length - at));
      if (!next.length) break;
      all.set(next, at);
      at += next.length;
    }
    return all.subarray(0, at);
  };
}

const invert = ([a, b, c, d, e, f]) => { const det = a * e - b * d; return [e / det, -b / det, (b * f - c * e) / det, -d / det, a / det, (c * d - a * f) / det]; };
const apply = ([a, b, c, d, e, f], [x, y]) => [a * x + b * y + c, d * x + e * y + f];

// Położenie obrazu wynikowego w pikselach pliku. Na obszarze jednej działki oba układy różnią się tylko przesunięciem, skalą i małym obrotem.
export function pixelTransform([west, south, east, north], width, height, { transform }, epsg) {
  const toFile = invert(transform);
  const place = (x, y) => apply(toFile, toGrid([x / RADIUS / RAD, Math.atan(Math.sinh(y / RADIUS)) / RAD], epsg));
  const origin = place(west, north), right = place(east, north), down = place(west, south);
  return [(right[0] - origin[0]) / width, (down[0] - origin[0]) / height, origin[0], (right[1] - origin[1]) / width, (down[1] - origin[1]) / height, origin[1]];
}

// Jeden obiekt na działkę: pamięta otwarte pliki, więc zmiana skali pobiera tylko nowe fragmenty.
export function planFileSource(options) {
  // Każdy odczyt ma własny sygnał, bo zmiana skali działa też po przerwaniu pozostałych zapytań okienka.
  const request = { ...options }, opened = new Map();
  let files = null, link = null;
  const open = file => {
    if (!opened.has(file.id)) opened.set(file.id, openTiff(fileReader(file.id, request, () => { link ??= safePlanningHref(file.href); })));
    return opened.get(file.id);
  };
  async function draw(document, tiff, epsg, { box, width, height }) {
    const found = pixelTransform(box, width, height, tiff.geo, epsg);
    const corners = [[0, 0], [width, 0], [0, height], [width, height]].map(corner => apply(found, corner)), side = (pick, axis) => pick(...corners.map(corner => corner[axis]));
    const part = await tiff.window([side(Math.min, 0) - 1, side(Math.min, 1) - 1, side(Math.max, 0) + 1, side(Math.max, 1) + 1], Math.hypot(found[0], found[3]));
    if (!part) return null;
    const sheet = document.createElement("canvas"), canvas = document.createElement("canvas");
    sheet.width = part.width; sheet.height = part.height;
    sheet.getContext("2d").putImageData(new ImageData(part.data, part.width, part.height), 0, 0);
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }), back = invert(found);
    ctx.imageSmoothingQuality = "high";
    const [x, y] = apply(back, [part.x, part.y]);
    ctx.setTransform(back[0] * part.scaleX, back[3] * part.scaleX, back[1] * part.scaleY, back[4] * part.scaleY, x, y);
    ctx.drawImage(sheet, 0, 0);
    return canvas;
  }
  return {
    crs: "EPSG:3857", endpoint: BACKENDS.Dzialki.baseUrl + "/api/mpzp-rysunek", layers: ["plan"], maxResolution: Infinity, planFile: true,
    // Adres do otwarcia w nowej karcie: tylko plik, który serwer gminy faktycznie wydał.
    get link() { return link; },
    // „accept” rozstrzyga, czy na działce jest rysunek. Arkusz może obejmować ją zasięgiem, a mieć tam pusty margines.
    async read(document, drawing, accept, signal) {
      request.signal = signal;
      files ??= await planFiles(request);
      const list = files.slice(0, MAX_OPENED);
      // Nagłówki są pobierane równolegle, a wycinek powstaje z pierwszego pasującego pliku w kolejności planów.
      for (let i = 0; i < list.length; i += PARALLEL) {
        const group = list.slice(i, i + PARALLEL), ready = group.map(open);
        for (const task of ready) task.catch(() => {});
        for (const [k, task] of ready.entries()) {
          signal.throwIfAborted();
          try {
            const tiff = await task, epsg = [tiff.geo?.epsg, group[k].epsg].find(value => Object.hasOwn(ZONES, value));
            if (!tiff.geo || !epsg) continue;
            const canvas = await draw(document, tiff, epsg, drawing);
            if (canvas && accept(canvas)) {
              // Kolejne skale korzystają już z tego samego arkusza.
              files = [group[k]];
              return canvas;
            }
          } catch (error) {
            signal.throwIfAborted();
            // Przerwane pobieranie nie może zostać na ponowną próbę.
            if (!(error instanceof UnsupportedTiff)) opened.delete(group[k].id);
          }
        }
      }
      return null;
    },
  };
}
