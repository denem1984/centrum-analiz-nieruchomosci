import { BACKENDS } from "../../config.js";

export const PROPERTY_TYPES = [
  ["mieszkanie", "Mieszkanie"], ["dom", "Dom"], ["działka", "Działka"],
  ["Lokal użytkowy", "Lokal użytkowy"], ["Nieruchomość komercyjna", "Nieruchomość komercyjna"],
];
export const RADII = [0, 1, 2, 5, 10, 20, 30];
export const TOLERANCES = [10, 20, 30, 40, 50];

// Usługa przyjmuje środek zakresu i tolerancję. 0–2 000 000 m² obejmuje każdą ofertę.
const NO_AREA_FILTER = { area: 1_000_000, tolerance: 100 };

export const numberFormat = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function searchValues({ location, propertyType, radius, mode, area, tolerance, min, max }) {
  const name = location.trim();
  if (name.length < 2) throw new Error("Wpisz pełną nazwę miejscowości lub wybierz ją z podpowiedzi.");
  const distance = Number(radius);
  if (!RADII.includes(distance) || !PROPERTY_TYPES.some(([id]) => id === propertyType)) {
    throw new Error("Wybierz poprawny promień i rodzaj nieruchomości.");
  }
  const basic = { location: name, propertyType, radius: distance };
  if (mode === "none") return { ...basic, ...NO_AREA_FILTER, filterLabel: "bez filtra powierzchni" };
  if (mode === "range") {
    const lower = positive(min);
    const upper = positive(max);
    const total = lower + upper;
    if (lower === null || upper === null || upper < lower || !Number.isFinite(total)) {
      throw new Error("Podaj dodatni zakres powierzchni. „Od” musi być mniejsze lub równe „Do”.");
    }
    return { ...basic, area: total / 2, tolerance: ((upper - lower) / total) * 100,
      filterLabel: `pow. ${numberFormat.format(lower)}–${numberFormat.format(upper)} m²` };
  }
  const target = positive(area);
  const percent = Number(tolerance);
  if (mode !== "percent" || target === null || !TOLERANCES.includes(percent)) {
    throw new Error("Podaj dodatnią powierzchnię i wybierz tolerancję.");
  }
  return { ...basic, area: target, tolerance: percent,
    filterLabel: `pow. ${numberFormat.format(target)} m² ±${percent}%` };
}

// The source wrapper builds these parameters with encodeURIComponent and keeps empty codes.
function offerUrl(path, params) {
  const query = Object.entries(params).map(([name, value]) => name + "=" + encodeURIComponent(value ?? "")).join("&");
  return new URL(path + "?" + query, BACKENDS.Oferty.baseUrl).href;
}

export function createOffersClient({ fetchImpl = globalThis.fetch, signal } = {}) {
  async function get(path, params, requestSignal) {
    const request = AbortSignal.any([signal, requestSignal, AbortSignal.timeout(120_000)].filter(Boolean));
    let response;
    try {
      response = await fetchImpl(offerUrl(path, params), {
        method: "GET", credentials: "omit", cache: "no-store", signal: request,
      });
    } catch {
      request.throwIfAborted();
      throw new Error("Nie udało się połączyć z usługą Oferty. Spróbuj ponownie.");
    }
    let data;
    try { data = await response.json(); }
    catch (error) {
      request.throwIfAborted();
      throw new Error("Usługa Oferty zwróciła nieczytelną odpowiedź.");
    }
    if (!response.ok || data?.error) {
      throw new Error(data?.error && typeof data.error === "string" ? data.error : "Usługa Oferty zwróciła HTTP " + response.status + ".");
    }
    return data;
  }
  return {
    async search(query, place, request) {
      const { area, tolerance, radius, propertyType } = query;
      const data = await get("/api/live/combined", {
        location: place.name, teryt: place.teryt, simc: place.simc, area, tolerance, radius, propertyType,
        // Z powiatem usługa ufa kodom i nie pyta GUS o miejscowość.
        ...(place.powiat && { powiat: place.powiat, gmina: place.gmina }),
      }, request);
      if (!Array.isArray(data?.offers)) throw new Error("W odpowiedzi zabrakło listy ofert.");
      return data;
    },
  };
}
