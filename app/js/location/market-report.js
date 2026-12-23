import { normalizeQuery } from "./normalize.js";

let latestOffers;
const listeners = new Set();

export function offersPlace(location) {
  if (!location?.place) return null;
  return {
    name: location.place.name,
    simc: location.place.simc7,
    teryt: location.place.terc7 ?? location.gmina.terc7,
    gmina: location.gmina.name,
    powiat: location.powiat.name,
    wojewodztwo: location.voivodeship.name,
  };
}

// Miasto wybrane w Start bez miejscowości: cała gmina miejska (kod kończy się na 1) albo miasto w gminie (4).
export function isStartCity(location, place) {
  const gmina = location?.gmina;
  return Boolean(gmina && place && !location.place && /[14]$/.test(gmina.terc7)
    && place.teryt === gmina.terc7 && place.name === gmina.name);
}

function priced(values) {
  return values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
}

function distribution(sorted) {
  const count = sorted.length;
  if (!count) return { count: 0, mean: null, median: null };
  const middle = Math.floor(count / 2);
  return {
    count,
    mean: sorted.reduce((total, value) => total + value / count, 0),
    median: count % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2,
  };
}

// `tail` to część wartości z każdego końca, która nie wpływa na szerokość przedziałów.
function priceBands(sorted, { limit = 4, tail = 0 } = {}) {
  if (!sorted.length) return [];
  const min = sorted[0], max = sorted.at(-1), cut = Math.floor(sorted.length * tail);
  const low = sorted[cut], high = sorted.at(-1 - cut);
  const rawStep = Math.max((high - low) / Math.min(limit, Math.ceil(Math.sqrt(sorted.length))), 0.01);
  const unit = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 5, 10].find(scale => scale * unit >= rawStep) ?? 10) * unit;
  const first = Math.floor(low / step) * step;
  const size = Math.max(1, Math.ceil((high - first) / step));
  if (low === high || !Number.isFinite(first + size * step)) {
    return [{ lower: min, upper: max, count: sorted.length }];
  }
  const bands = Array.from({ length: size }, (_, i) => ({
    lower: first + i * step, upper: first + (i + 1) * step, count: 0,
  }));
  // Dalsze wartości mieszczą się w jednym zwykłym przedziale albo trafiają do otwartego.
  const last = first + size * step;
  if (min < first) bands.unshift({ lower: min < first - step ? null : first - step, upper: first, count: 0 });
  if (max > last) bands.push({ lower: last, upper: max > last + step ? null : last + step, count: 0 });
  let index = 0;
  for (const value of sorted) {
    while (index < bands.length - 1 && value >= bands[index].upper) index += 1;
    bands[index].count += 1;
  }
  return bands;
}

function summarizeOfferPrices(offers) {
  const totals = priced(offers.map(row => row.price));
  const rates = priced(offers.map(row => row.priceM2));
  return {
    count: offers.length,
    totalPrices: distribution(totals),
    unitPrices: distribution(rates),
    priceBands: { total: priceBands(totals), unit: priceBands(rates) },
  };
}

export function selectedOfferRows(offers) {
  return offers.map(({ location, source, area, price, priceM2 }) => ({ location, source, area, price, priceM2 }));
}

export function rateBands(values) {
  return priceBands(priced(values), { limit: 8, tail: 0.05 });
}

export function summarizeOffers(result, query, place, { demo, now = new Date() }) {
  return {
    place: { ...place },
    propertyType: query.propertyType,
    demo,
    at: now.toISOString(),
    radius: query.radius,
    areaFilter: query.filterLabel,
    ...summarizeOfferPrices(result.offers),
    sources: result.sources.length,
    failedSources: result.sources.filter((item) => item.failed).length,
    limitedRadiusSources: result.sources.filter((item) => !item.failed && query.radius > 0
      && (item.radiusSupported === false || (item.appliedRadius != null && item.appliedRadius < query.radius))).length,
  };
}

export function saveOffersReport(summary) {
  latestOffers = summary;
  for (const listener of listeners) listener();
}

export function saveSelectedOffersReport(rows) {
  if (latestOffers) {
    const summary = {
      ...latestOffers,
      selected: rows.length ? summarizeOfferPrices(rows) : undefined,
    };
    saveOffersReport(summary);
    return summary;
  }
}

export function subscribeOffersReport(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function offerType(params) {
  if (params.layer === "lokale" && params.function === "mieszkalna") return "mieszkanie";
  if (params.layer === "dzialki" && params.land_record_mode === "unbuilt_land") return "działka";
  if (params.layer === "dzialki" && params.land_record_mode === "built_land"
      && params.building_type?.startsWith("only:mieszkalny")) return "dom";
  return null;
}

export function matchOffersReport({ location, params, records, demo, offers = latestOffers }) {
  const place = offersPlace(location);
  // Transakcje całej gminy miejskiej i oferty tego miasta obejmują ten sam obszar.
  const city = !place && location?.gmina?.terc7.at(-1) === "1" ? location.gmina : null;
  if (!place && !city) return { reason: "Ustal miejscowość w Start, aby dołączyć wyniki Ofert." };
  if (!records) return { reason: "Najpierw wyszukaj transakcje RCN." };
  if (city ? params.area_admin_level !== "gmina" || params.gmina_teryt6 !== city.terc7.slice(0, 6)
    : params.area_admin_level === "gmina" || normalizeQuery(params.city) !== normalizeQuery(place.name)
      || params.teryt !== place.teryt.slice(0, 6)) {
    return { reason: "Przeprowadź analizę RCN dla " + (city ? "miasta" : "miejscowości") + " ze Startu." };
  }
  const type = offerType(params);
  if (!type) return { reason: "Wybierz w RCN lokale mieszkalne, grunt niezabudowany lub grunt z wyłącznie mieszkalną zabudową, ewentualnie z garażem i budynkami gospodarczymi." };
  if (!offers || offers.demo !== demo) return { reason: "Najpierw wyszukaj Oferty dla tej miejscowości." };
  if (city ? !isStartCity(location, offers.place) : offers.place.simc !== place.simc || offers.place.teryt !== place.teryt) {
    return { reason: "Ostatnie wyszukiwanie Ofert dotyczy innej miejscowości. Pobierz oferty dla tej ze Startu." };
  }
  if (offers.propertyType !== type) return { reason: "Przeprowadź wyszukiwanie Ofert dla typu „" + type + "”." };
  if (!offers.count) return { reason: "Ostatnie wyszukiwanie Ofert dla tej lokalizacji nie zwróciło wyników." };
  const { selected } = offers;
  const selectedOffers = selected && { ...offers, ...selected, scope: "selected", resultCount: offers.count };
  return { offers, selectedOffers };
}
