import { BACKENDS } from "../app/js/config.js";

const api = Object.values(BACKENDS).map(backend => backend.baseUrl);
const fixedMaps = [
  "https://services.gugik.gov.pl", "https://uldk.gugik.gov.pl", "https://mapy.geoportal.gov.pl",
  "https://integracja.gugik.gov.pl", "https://integracja01.gugik.gov.pl", "https://integracja02.gugik.gov.pl",
  "https://rejestr-urbanistyczny.gov.pl", "https://opendata.geoportal.gov.pl", "https://vmpzp.igeomap.pl",
  "https://wms.e-mapa.net", "https://wody.isok.gov.pl", "https://server.arcgisonline.com",
  "https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org",
];

export function hostingPolicy({ municipalHttps = true } = {}) {
  const arbitraryMunicipalHosts = municipalHttps ? ["https:"] : [];
  return [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    ["connect-src 'self'", ...api, ...fixedMaps, "https://nominatim.openstreetmap.org",
      "https://ryzyko.ios.gov.pl", ...arbitraryMunicipalHosts].join(" "),
    ["img-src 'self' data: blob:", ...fixedMaps, ...arbitraryMunicipalHosts].join(" "),
    "font-src 'self'", "object-src 'none'", "base-uri 'none'",
    "frame-src 'self'", "frame-ancestors 'none'", "form-action 'self'", "worker-src 'self' blob:",
  ].join("; ");
}
