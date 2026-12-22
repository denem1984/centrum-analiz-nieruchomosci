import { BACKENDS } from "../../config.js";
import { REGISTRATION_GROUP_DESCRIPTIONS } from "./egib.js";
import { planningRequest } from "./planning-services.js";

export const CITY_OWNERSHIP_MAP = BACKENDS.Dzialki.baseUrl + "/api/ownership-map";
export const CITY_OWNERSHIP_SOURCES = CITY_OWNERSHIP_MAP + "/sources";

// Miejskie mapy własności dla powiatów, które nie podają grup rejestrowych w usłudze EGiB.
// Serwery miast nie wysyłają CORS, a Sosnowiec działa tylko przez http. Obrazy przekazuje więc usługa Działki.
// Kolory i opisy pochodzą z legendy (GetLegendGraphic) danego miasta.
// Powiat wrocławski (WroSIP) koloruje te same 16 grup, a część z nich oznacza dwubarwnymi paskami.
const group = (number) => number + " - " + REGISTRATION_GROUP_DESCRIPTIONS[number];
export const CITY_OWNERSHIP = Object.freeze([
  {
    id: "krakow",
    county: "1261",
    name: "Kraków",
    bounds: [49.966, 19.7893, 50.1288, 20.2187],
    minZoom: 15,
    attribution: "© Urząd Miasta Krakowa, MSIP",
    legend: [
      ["#ffff73", "GK - Gmina Kraków"], ["#ffffbe", "GK - oddane we władanie"], ["#f6c567", "GK - współwłasność"],
      ["#de9e66", "GK - użytkowanie wieczyste"], ["#f0b0cf", "SP - Skarb Państwa"], ["#f0d1ff", "SP - oddane we władanie"],
      ["#ffbebe", "SP - współwłasność"], ["#ff73df", "SP - użytkowanie wieczyste"], ["#ff7f7f", "SP - nieuregulowany stan"],
      ["#73b273", "PG - Powiat grodzki"], ["#d3ffbe", "PG - oddane we władanie"], ["#e9ffbe", "PG - współwłasność"],
      ["#beffe8", "PG - użytkowanie wieczyste"], ["#00e6a9", "PZ - Powiat ziemski"], ["#ca7af5", "WM - Województwo Małopolskie"],
      ["#f5ca7a", "FP - Osoby fizyczne i prawne"], ["#9696c8", "OP - Osoby prawne"], ["#b2b2b2", "OF - Osoby fizyczne"],
      ["#ffffff", "Grupa własności nieprzypisana"],
    ],
  },
  {
    id: "zory",
    county: "2479",
    name: "Żory",
    bounds: [49.9959, 18.5999, 50.0819, 18.7773],
    minZoom: 15,
    // Serwer rysuje tylko do skali 1:10 000, więc dalszy widok wymaga większego obrazu kafelka.
    tilePixels: { 15: 450 },
    attribution: "© Gmina Miejska Żory, ZIIP",
    legendNote: "Kreskowanie na kolorze oznacza użytkowników wieczystych, osoby prawne lub inne podmioty.",
    legend: [
      ["#ff0033", "Skarb Państwa i państwowe osoby prawne"], ["#ff9900", "Województwo"], ["#ffec7f", "Powiaty i związki powiatów"],
      ["#007400", "Gminy i samorządowe osoby prawne"], ["#b2df8a", "Spółdzielnie i wspólnoty gruntowe"],
      ["#c8b482", "Spółki prawa handlowego i inne podmioty ewidencyjne"], ["#dc89ff", "Kościoły i związki wyznaniowe"],
      ["#dcc8c5", "Osoby fizyczne"],
    ],
  },
  {
    id: "tychy",
    county: "2477",
    name: "Tychy",
    bounds: [50.0766, 18.9241, 50.1767, 19.0933],
    minZoom: 14,
    attribution: "© Urząd Miasta Tychy",
    legend: [
      ["#ffff99", "Gmina"], ["#f2eb6f", "Gmina - gospodarowanie zasobem przez inny podmiot"], ["#fbfb04", "Gmina - trwały zarząd"],
      ["#e88a04", "Gmina - użytkowanie wieczyste"], ["#ffff00", "Gmina - wykonywanie praw SP (kratka)"],
      ["#ffa104", "Gmina - wykonanie praw Skarbu Państwa"], ["#ffd76f", "Gmina - oddane w użytkowanie"], ["#eb6804", "Gmina - współwłasność"],
      ["#d0ddd0", "Inny podmiot grupowy"], ["#3394ff", "Instytucja"], ["#c38dff", "Instytucja - współwłasność"],
      ["#e4bcff", "Instytucja - gospodarowanie (zasobem, wodami)"], ["#e4c3b9", "Instytucja - trwały zarząd"],
      ["#ccffff", "Osoba fizyczna"], ["#99ccff", "Osoba fizyczna - współwłasność"],
      ["#3390b2", "Osoba fizyczna - współwłasność oddana w użytkowanie"], ["#bc65da", "Osoba fizyczna - gospodarowanie zasobem"],
      ["#8665da", "Osoba fizyczna - oddane w użytkowanie"], ["#004336", "Powiat"], ["#008a36", "Powiat - trwały zarząd"],
      ["#005e00", "Powiat - wykonywanie praw SP (kratka)"], ["#993366", "Skarb Państwa"], ["#00ff00", "Skarb Państwa - współwłasność"],
      ["#ff8380", "Skarb Państwa - gospodarowanie"], ["#ff6b80", "Skarb Państwa - współwłasność, trwały zarząd"],
      ["#ffb297", "Skarb Państwa - użytkowanie wieczyste"], ["#ff99cc", "Skarb Państwa - wykonywanie praw SP (kratka)"],
      ["#ffe4da", "Skarb Państwa - wykonanie praw Skarbu Państwa"], ["#99cc00", "Województwo - gospodarowanie zasobem"],
      ["#808000", "Województwo (kratka: wykonywanie praw SP)"],
    ],
  },
  {
    id: "piekary",
    county: "2471",
    name: "Piekary Śląskie",
    bounds: [50.3303, 18.9136, 50.4212, 19.0431],
    minZoom: 14,
    attribution: "© Urząd Miasta Piekary Śląskie, SIP",
    legendNote: "Kreskowanie na kolorze oznacza użytkowanie wieczyste, trwały zarząd, współwłasność lub pozostałe grunty danego właściciela.",
    legend: [
      ["#ff0033", "Skarb Państwa"], ["#00cc00", "Gmina"], ["#ffcc33", "Miasto na prawach powiatu"],
      ["#cccc00", "Osoby fizyczne"], ["#9999ff", "Inne osoby prawne"], ["#c0c0c0", "Inna własność"],
    ],
  },
  {
    id: "sosnowiec",
    county: "2475",
    name: "Sosnowiec",
    bounds: [50.2239, 19.0697, 50.3182, 19.3192],
    minZoom: 14,
    attribution: "© Urząd Miejski w Sosnowcu, ZSIP",
    legendNote: "Kolory na mapie są jaśniejsze niż w legendzie. Kreskowanie oznacza władanie innych podmiotów lub współwłaścicieli.",
    legend: [
      ["#9999ff", "Województwo"], ["#006600", "Gmina; gmina i osoba prawna"], ["#00cc33", "Gmina i osoba fizyczna"],
      ["#00cc99", "Gmina i wspólnota"], ["#33ffcc", "Gmina, osoba fizyczna i wspólnota"], ["#ccff00", "Gmina, osoba prawna i fizyczna"],
      ["#ffcc66", "Powiat"], ["#ff0033", "Skarb Państwa; także z gminą lub osobą fizyczną"],
      ["#ff6600", "Skarb Państwa z osobą prawną, wspólnotą, powiatem lub kilkoma podmiotami"], ["#dcc8c8", "Osoba fizyczna"],
      ["#c8b482", "Osoba prawna"], ["#9d8569", "Osoba prawna z osobą fizyczną lub wspólnotą"], ["#0000ff", "Wspólnota"],
      ["#999999", "Inne połączenie praw, bez opisu w legendzie miasta (np. ulice w zarządzie)"],
    ],
  },
  {
    id: "wroclawski",
    county: "0223",
    name: "powiat wrocławski",
    bounds: [50.8062, 16.5562, 51.2775, 17.3799],
    minZoom: 14,
    attribution: "© Powiat Wrocławski – WroSIP",
    legendNote: "Ukośne paski: szaro-błękitne " + group(2) + "; szaro-czerwone " + group(8) + "; pomarańczowo-żółte " + group(9)
      + "; szaro-beżowe " + group(12) + "; jasno- i ciemnoszare " + group(14) + ".",
    legend: [...[[1, "#c2a0d7"], [3, "#a0d7c2"], [4, "#ffa900"], [5, "#ffd37f"], [6, "#ffbebe"], [7, "#ff0000"], [10, "#ffedd6"],
      [11, "#d7c2a0"], [13, "#b4b4b4"], [15, "#e38c6c"], [16, "#c50707"]].map(([number, color]) => [color, group(number)]), ["#ffffff", "Brak danych"]],
  },
]);

export const cityOwnership = (id) => CITY_OWNERSHIP.find((city) => city.id === id) ?? null;
export const belongsToCity = (city, feature) => String(feature?.properties?.id_dzialki ?? "").startsWith(city.county);

export function cityOwnershipForFeatures(features, zoom) {
  return CITY_OWNERSHIP.find((city) => zoom >= city.minZoom && features.some((feature) => belongsToCity(city, feature))) ?? null;
}

// Usługa bez tej funkcji odpowiada 404. Zostaje wtedy dotychczasowa mapa z geometrii krajowych.
let available = null;
export function resetCityOwnership() { available = null; }
export async function cityOwnershipAvailable(city, options) {
  if (!available) {
    try {
      const answer = await planningRequest(CITY_OWNERSHIP_SOURCES, options);
      available = new Set(Array.isArray(answer?.sources) ? answer.sources : []);
    } catch (error) {
      options?.signal?.throwIfAborted();
      if (error?.status !== 404) return false;
      available = new Set();
    }
  }
  return available.has(city.id);
}

export function buildCityOwnershipUrl(id, bbox, pixels = 256) {
  return CITY_OWNERSHIP_MAP + "?" + new URLSearchParams({ source: id, bbox: bbox.join(","), width: String(pixels), height: String(pixels) });
}

export function createCityOwnershipLayer(L, city) {
  const [south, west, north, east] = city.bounds;
  const layer = L.tileLayer.wms(CITY_OWNERSHIP_MAP, {
    pane: "dzialki-ownership-pane", version: "1.3.0", crs: L.CRS.EPSG3857, format: "image/png", transparent: true,
    crossOrigin: "anonymous", minZoom: city.minZoom, maxZoom: 22, bounds: [[south, west], [north, east]],
    updateWhenZooming: false, updateWhenIdle: true, keepBuffer: 1, className: "dzialki-thematic-tile-ownership-city",
    attribution: city.attribution,
  });
  const wmsUrl = layer.getTileUrl;
  layer.getTileUrl = (coords) => {
    const bbox = /[?&]bbox=([^&]+)/i.exec(wmsUrl.call(layer, coords))[1];
    return buildCityOwnershipUrl(city.id, decodeURIComponent(bbox).split(","), city.tilePixels?.[coords.z]);
  };
  // Zapis do PDF rozpoznaje po tych polach warstwę własności i właściwą legendę.
  layer.on("tileloadstart", ({ tile }) => {
    tile.dataset.reportPlanningLayer = "ownership";
    tile.dataset.ownershipCity = city.id;
  });
  return layer;
}
