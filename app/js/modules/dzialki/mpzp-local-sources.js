import { BACKENDS } from "../../config.js";

// Miasta, których planów nie ma w usłudze krajowej, a spis EZiUDP nie wystarcza do ich odczytania.
// Pomiar i uzasadnienie: reports/mpzp-pokrycie.md
const relay = source => BACKENDS.Dzialki.baseUrl + "/api/mpzp-map?source=" + source;
const relayed = (source, options) => ({ endpoint: relay(source), crs: "EPSG:3857", layers: ["mpzp"], infoLayers: ["mpzp"], ...options });
// WMS Wrocławia nie pozwala przeglądarce odczytać odpowiedzi. Ten sam serwer podaje plany, granice i rysunek przez ArcGIS REST.
const WROCLAW = "https://gis.um.wroc.pl/portal_srv/rest/services/app_mpzp_wroclaw/MapServer";
// wholeDrawing: usługa krajowa nie rysuje w tym mieście niczego ponad rysunek miasta, więc mapa nie musi na nią czekać.
// W Warszawie i Kielcach usługa krajowa dorysowuje linie, których nie ma w warstwach miasta.
const CITIES = Object.freeze({
  "026401": { server: WROCLAW, endpoint: WROCLAW + "/export", crs: "EPSG:3857", layers: ["9"], infoLayers: [], planLayers: { inForce: 13, draft: 14, pending: 15 }, maxResolution: 10, wholeDrawing: true },
  "226101": { endpoint: "https://geogdansk.pl/server/services/WUiA/MPZP_NA_WMS/MapServer/WMSServer", crs: "EPSG:4326", layers: ["0"], infoLayers: ["0"], wholeDrawing: true },
  "146501": { endpoint: "https://wms.um.warszawa.pl/serwis", crs: "EPSG:3857", infoFormat: "text/xml", infoLayers: ["MPZP_PRZEZNACZENIE_TERENU"],
    layers: ["MPZP_PRZEZNACZENIE_TERENU", "MPZP_NIEPRZEKRACZALNE_LINIE_ZABUDOWY", "MPZP_OBOWIAZUJACE_LINIE_ZABUDOWY"] },
  "206101": { endpoint: "https://wms.gisbialystok.pl/arcgis/services/MPZP_WMS/MapServer/WMSServer", crs: "EPSG:4326", layers: ["0", "3"], infoLayers: ["0", "1"], wholeDrawing: true },
  "247101": relayed("piekary", { crs: "EPSG:4326", wholeDrawing: true }),
  "326201": relayed("szczecin", { wholeDrawing: true }),
  "266101": relayed("kielce"),
  "246601": relayed("gliwice", { crs: "EPSG:4326", wholeDrawing: true }),
  // Usługa krajowa nie odpowiada na pytania o Sosnowiec.
  "247501": relayed("sosnowiec", { first: true, wholeDrawing: true }),
  // Usługa krajowa zna tu samo oznaczenie terenu, a miasto także plan, uchwałę i dokument. Rysunek miasta to jednolita plama, więc zostaje krajowy.
  "246901": relayed("katowice", { crs: "EPSG:4326", layers: [], first: true }),
});
// Wspólne serwery gmin bez zgody na odczyt w przeglądarce; usługa Działki ma ich zamkniętą listę.
const RELAYED_HOSTS = new Set(["app.e-swietokrzyskie.pl", "mapa.inspire-hub.pl", "voxly.pl"]);

export const citySource = code => CITIES[code] ?? null;
export const relayedSource = (code, endpoint) => RELAYED_HOSTS.has(new URL(endpoint).hostname) ? relayed(code) : null;

// Ewidencja dzieli te miasta na jednostki z własnym kodem, a plany prowadzi całe miasto.
export const planningCommune = code => /^(?:0264|1061|1261|1465|3064)\d\d$/.test(code ?? "") ? code.slice(0, 4) + "01" : code;

const GISON_ACT = "app.AktPlanowaniaPrzestrzennego.MPZP";
export const isGison = endpoint => new URL(endpoint).hostname === "rastry.gison.pl";

// Warstwa tytułów w gison ma zasięg w stopniach, choć jest opisana jako EPSG:2180. Zapytanie musi użyć zasięgu, który serwer sam ogłasza.
export function gisonSource(endpoint, xml) {
  const layer = xml.split(/<Layer\b/).find(part => part.includes("<Name>" + GISON_ACT + "</Name>"));
  if (!layer) return null;
  const east = Number(layer.match(/<BoundingBox\b[^>]*\bmaxx="([\d.]+)"/)?.[1]);
  if (!(east > 0 && east < 180)) throw new Error("Nieobsługiwany zasięg gminnego WMS.");
  return { endpoint, crs: "EPSG:2180", layers: [], infoLayers: [GISON_ACT], gison: true };
}
