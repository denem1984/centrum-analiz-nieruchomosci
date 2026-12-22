import { BACKENDS } from "../app/js/config.js";

export const staticSecurityHeaders = Object.freeze({
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
});

const versionedVendor = [
  "/vendor/dzialki/leaflet-1.9.4/",
  "/vendor/dzialki/proj4-2.9.0/",
  "/vendor/oferty/sheetjs-0.20.3/",
  "/vendor/rcn/chartjs-4.5.1/",
];

export function hostingCacheControl(path) {
  if (path === "/" || path === "/index.html") return "no-cache";
  if (path.startsWith("/data/")) return "public, max-age=3600, must-revalidate";
  if (versionedVendor.some(prefix => path.startsWith(prefix))) return "public, max-age=31536000, immutable";
  if (path.startsWith("/vendor/")) return "public, max-age=604800, must-revalidate";
  return null;
}

export function readCspMode(args) {
  const reportOnly = args.includes("--csp-report-only");
  const enforce = args.includes("--csp-enforce");
  if (reportOnly && enforce) throw new Error("Wybierz tylko jeden tryb CSP.");
  if (enforce) return "enforce";
  return reportOnly ? "report-only" : null;
}

const api = Object.values(BACKENDS).map(backend => backend.baseUrl);
const fixedMaps = [
  "https://services.gugik.gov.pl", "https://uldk.gugik.gov.pl", "https://mapy.geoportal.gov.pl",
  "https://integracja.gugik.gov.pl", "https://integracja01.gugik.gov.pl", "https://integracja02.gugik.gov.pl",
  "https://rejestr-urbanistyczny.gov.pl", "https://opendata.geoportal.gov.pl", "https://vmpzp.igeomap.pl",
  "https://wms.e-mapa.net", "https://serwis.wrosip.pl", "https://wody.isok.gov.pl", "https://server.arcgisonline.com",
  "https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org",
];

export function hostingPolicy({ municipalHttps = true } = {}) {
  const arbitraryMunicipalHosts = municipalHttps ? ["https:"] : [];
  return [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    ["connect-src 'self'", ...api, ...fixedMaps, "https://nominatim.openstreetmap.org",
      "https://ryzyko.ios.gov.pl", ...arbitraryMunicipalHosts].join(" "),
    ["img-src 'self' data: blob:", BACKENDS.Dzialki.baseUrl, ...fixedMaps].join(" "),
    "font-src 'self'", "object-src 'none'", "base-uri 'none'",
    "frame-src 'self' https://serwis.wrosip.pl", "frame-ancestors 'none'", "form-action 'self'", "worker-src 'self' blob:",
  ].join("; ");
}
