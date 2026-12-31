// Projekt planu ogólnego z usługi GUGiK: opis punktu oraz strefy i obszar uzupełnienia zabudowy na całej działce. Usługa nie podaje granic jako danych, ale oddaje rysunek z ich kształtami.
import { plainText } from "./mpzp-point-info.js";
import { planningRequest, POG_GUGIK_WMS } from "./planning-services.js";
import { isShown, limits, parcelFrame } from "./pog-parcel.js";

const ZONES = "strefaPlanistyczna", INFILL = "obszarUzupelnieniaZabudowy", ACT = "aktPlanowaniaprzestrzennego";
const SIZE = 2000, MAX_SHAPES = 12, TIMEOUT_MS = 8500;

const box = values => {
  if (!values.every(Number.isFinite)) throw new TypeError("Nieprawidłowe miejsce w układzie EPSG:2180.");
  return values.map(value => value.toFixed(2)).join(",");
};
const COMMON = { SERVICE: "WMS", VERSION: "1.1.1", STYLES: "", SRS: "EPSG:2180" };

export function buildDraftInfoUrl([east, north]) {
  const layers = [ZONES, INFILL, ACT].join(",");
  return POG_GUGIK_WMS + "?" + new URLSearchParams({ ...COMMON, REQUEST: "GetFeatureInfo", LAYERS: layers, QUERY_LAYERS: layers,
    BBOX: box([east - 0.5, north - 0.5, east + 0.5, north + 0.5]), WIDTH: "101", HEIGHT: "101", X: "50", Y: "50",
    FORMAT: "image/png", INFO_FORMAT: "text/xml", FEATURE_COUNT: "10" });
}

// Domyślny styl rysuje obszar uzupełnienia samymi kreskami. Jednolite wypełnienie daje jego dokładny kształt.
const plainStyle = layer => '<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld"><NamedLayer><Name>' + layer
  + '</Name><UserStyle><FeatureTypeStyle><Rule><PolygonSymbolizer><Fill><CssParameter name="fill">#ff0000</CssParameter></Fill></PolygonSymbolizer></Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>';

export function buildDraftShapeUrl(frame, layer = ZONES) {
  if (![ZONES, INFILL].includes(layer)) throw new TypeError("Nieznana warstwa projektu planu ogólnego.");
  return POG_GUGIK_WMS + "?" + new URLSearchParams({ ...COMMON, REQUEST: "GetMap", LAYERS: layer, BBOX: box(frame),
    WIDTH: String(SIZE), HEIGHT: String(SIZE), FORMAT: "image/svg+xml", TRANSPARENT: "TRUE", SLD_BODY: plainStyle(layer) });
}

const newestFirst = (a, b) => (b.wersja ?? "").localeCompare(a.wersja ?? "");
const unique = items => items.filter((item, i) => items.findIndex(other => other.oznaczenie === item.oznaczenie) === i);

export function parseDraftInfo(xml) {
  if (!/<FeatureCollection\b/.test(xml) || /ServiceException/.test(xml)) throw new Error("Nieprawidłowa odpowiedź usługi projektów planów ogólnych.");
  const items = [...xml.matchAll(/<Layer Name="([^"]*)">([\s\S]*?)<\/Layer>/g)].map(([, layer, body]) => {
    const fields = new Map([...body.matchAll(/<Attribute Name="([^"]*)">([^<]*)</g)].map(([, name, value]) => [plainText(name), plainText(value)]));
    const get = name => fields.get(name) || undefined;
    return { layer, get, wersja: get("Wersja id"), space: get("Przestrzeń nazw") };
  }).filter(item => !item.get("Koniec wersji obiektu")).sort(newestFirst);
  const of = name => items.filter(item => item.layer === name);
  const zones = unique(of(ZONES).map(({ get }) => ({ oznaczenie: get("Oznaczenie") ?? get("Symbol"), nazwa: get("Nazwa"),
    profilPodstawowy: get("Profil podstawowy"), profilDodatkowy: get("Profil dodatkowy"),
    ...limits(get("Maksymalna wysokość zabudowy"), get("Maksymalna nadziemna intensywność zabudowy"), get("Maksymalny udział powierzchni zabudowy"), get("Minimalny udział powierzchni biologicznie czynnej")) }))
    .filter(item => item.oznaczenie));
  const act = of(ACT)[0], first = act ?? of(ZONES)[0];
  return { zones, infill: [...new Set(of(INFILL).map(({ get }) => get("Oznaczenie")).filter(Boolean))], space: (of(ZONES)[0] ?? of(INFILL)[0] ?? act)?.space,
    plan: first ? { id: first.space, tytul: act?.get("Tytuł"), status: first.get("Status"), wersjaOd: first.get("Obowiązuje od") } : null };
}

// Liczą się tylko wypełnione obszary z prostych odcinków, bez tła, linii i znaczków.
export function parseDraftShapes(svg, [west, south, east, north]) {
  const [, width, height] = /<svg\b[^>]*\bviewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)?.map(Number) ?? [];
  if (!(width > 0 && height > 0)) throw new Error("Nieprawidłowy rysunek projektu planu ogólnego.");
  const place = (x, y) => [west + x / width * (east - west), north - y / height * (north - south)];
  return [...svg.matchAll(/<(path|rect)\b([^>]*)>/g)].flatMap(([, tag, text]) => {
    const get = name => new RegExp("(?:^|\\s)" + name + "=\"([^\"]*)\"").exec(text)?.[1] ?? "";
    const fill = /(?:^|[;\s])fill:\s*([^;]+)/.exec(get("style"))?.[1];
    if (!fill || fill === "none" || /^rgb\(100%, ?100%, ?100%\)$/.test(fill)) return [];
    if (get("transform")) throw new Error("Nieznany zapis rysunku projektu planu ogólnego.");
    if (tag === "rect") {
      const [x, y, w, h] = ["x", "y", "width", "height"].map(name => Number(get(name)));
      return [[[place(x, y), place(x + w, y), place(x + w, y + h), place(x, y + h)]]];
    }
    const d = get("d");
    if (/[^MLZ\d\s.,e+-]/.test(d)) return [];
    const rings = d.split("M").map(part => (part.match(/-?[\d.]+(?:e[+-]?\d+)?/g) ?? []).map(Number))
      .map(values => Array.from({ length: values.length >> 1 }, (_, i) => place(values[2 * i], values[2 * i + 1]))).filter(ring => ring.length > 2);
    return rings.length ? [rings] : [];
  });
}

const reader = ({ signal, fetchImpl, retryDelay }) => url => planningRequest(url, { signal, fetchImpl, retryDelay, format: "text", timeout: TIMEOUT_MS });

export async function draftPogAt({ lng, lat }, { loadProjection, ...options }) {
  const project = await loadProjection();
  options.signal?.throwIfAborted();
  const data = parseDraftInfo(await reader(options)(buildDraftInfoUrl(project([lng, lat]))));
  return { ...data, ...(data.plan ? { source: "GUGiK" } : {}) };
}

// Kształt pochodzi z rysunku, a opis z pytania o punkt w jego środku. Każda niejasność kończy się błędem i zostaje odczyt w jednym punkcie.
export function draftParcelAreas({ geometry, loadProjection, ...options }) {
  const read = reader(options);
  return async result => {
    const { box: [west, south, east, north], share } = await parcelFrame(geometry, loadProjection);
    options.signal?.throwIfAborted();
    const half = Math.max(east - west, north - south, 10) * 0.51, x = (west + east) / 2, y = (south + north) / 2;
    const frame = [x - half, y - half, x + half, y + half].map(value => Number(value.toFixed(2)));
    const near = rings => {
      const points = rings.flat();
      return points.some(point => point[0] > west) && points.some(point => point[0] < east) && points.some(point => point[1] > south) && points.some(point => point[1] < north);
    };
    const visible = udzial => isShown({ udzial, obszar: udzial * share.area });
    async function load(layer, known, pick) {
      const shapes = parseDraftShapes(await read(buildDraftShapeUrl(frame, layer)), frame).filter(near)
        .map(rings => ({ rings, udzial: share(rings) })).filter(item => visible(item.udzial)).sort((a, b) => b.udzial - a.udzial);
      const kept = [];
      let covered = 0;
      // Powtórzone wersje leżą na znanych już obszarach i niczego nie dodają.
      for (const { rings } of shapes) {
        const all = share(...kept, rings);
        if (!visible(all - covered)) continue;
        if (kept.length === MAX_SHAPES) throw new Error("Zbyt wiele obszarów na działce.");
        kept.push(rings);
        covered = all;
      }
      const found = new Map();
      await Promise.all(kept.map(async rings => {
        const data = parseDraftInfo(await read(buildDraftInfoUrl(share.middle(rings)))), items = pick(data);
        // Na granicy gmin rysunek obejmuje też projekt sąsiedniej gminy.
        if (!items.length || result.space && data.space !== result.space) return;
        if (items.length > 1) throw new Error("Projekty planu nakładają się.");
        const [item] = items;
        if (!found.has(item.oznaczenie)) found.set(item.oznaczenie, { item, areas: [] });
        found.get(item.oznaczenie).areas.push(rings);
      }));
      const list = [...found.values()].map(({ item, areas }) => ({ ...item, ...share.measure(...areas) })).filter(isShown).sort((a, b) => b.udzial - a.udzial);
      if (known.length && !known.some(symbol => found.has(symbol)) || list.reduce((sum, item) => sum + item.udzial, 0) > 1.01) throw new Error("Rysunek projektu nie zgadza się z opisem.");
      return list;
    }
    const [zones, infill] = await Promise.all([load(ZONES, result.zones.map(zone => zone.oznaczenie), data => data.zones),
      load(INFILL, result.infill, data => data.infill.map(oznaczenie => ({ oznaczenie }))).catch(() => { options.signal?.throwIfAborted(); return null; })]);
    return zones.length ? { zones, infill } : null;
  };
}
