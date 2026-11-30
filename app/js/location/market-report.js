import { normalizeQuery } from "./normalize.js";

let latestOffers;
const listeners = new Set();

export function offersPlace(location) {
  if (!location?.place) return null;
  return {
    name: location.place.name,
    simc: location.place.simc7,
    teryt: location.place.terc7 ?? location.gmina.terc7,
    powiat: location.powiat.name,
    wojewodztwo: location.voivodeship.name,
  };
}

function distribution(values) {
  const sorted = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  const count = sorted.length;
  if (!count) return { count: 0, mean: null, median: null };
  const middle = Math.floor(count / 2);
  return {
    count,
    mean: sorted.reduce((total, value) => total + value / count, 0),
    median: count % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2,
  };
}

function summarizeOfferPrices(offers) {
  return {
    count: offers.length,
    totalPrices: distribution(offers.map((row) => row.price)),
    unitPrices: distribution(offers.map((row) => row.priceM2)),
  };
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
    saveOffersReport({
      ...latestOffers,
      selected: rows.length ? summarizeOfferPrices(rows) : undefined,
    });
  }
}

export function subscribeOffersReport(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function offerType(params) {
  if (params.layer === "lokale" && params.function === "mieszkalna") return "mieszkanie";
  if (params.layer === "dzialki" && params.land_record_mode === "unbuilt_land") return "działka";
  if (params.layer === "dzialki" && params.land_record_mode === "built_land"
      && ["only:mieszkalny", "only:mieszkalny+gospodarczy"].includes(params.building_type)) return "dom";
  return null;
}

export function matchOffersReport({ location, params, records, demo, offers = latestOffers }) {
  const place = offersPlace(location);
  if (!place) return { reason: "Ustal miejscowość w Start, aby dołączyć wyniki Ofert." };
  if (!records) return { reason: "Najpierw wyszukaj transakcje RCN." };
  if (params.area_admin_level === "gmina" || normalizeQuery(params.city) !== normalizeQuery(place.name)
      || params.teryt !== place.teryt.slice(0, 6)) {
    return { reason: "Przeprowadź analizę RCN dla miejscowości ze Startu." };
  }
  const type = offerType(params);
  if (!type) return { reason: "Wybierz w RCN lokale mieszkalne, grunt niezabudowany lub grunt z wyłącznie mieszkalną i ewentualnie gospodarczą zabudową." };
  if (!offers || offers.demo !== demo) return { reason: "Najpierw wyszukaj Oferty dla tej miejscowości." };
  if (offers.place.simc !== place.simc || offers.place.teryt !== place.teryt) {
    return { reason: "Ostatnie wyszukiwanie Ofert dotyczy innej miejscowości. Pobierz oferty dla tej ze Startu." };
  }
  if (offers.propertyType !== type) return { reason: "Przeprowadź wyszukiwanie Ofert dla typu „" + type + "”." };
  if (!offers.count) return { reason: "Ostatnie wyszukiwanie Ofert dla tej lokalizacji nie zwróciło wyników." };
  const { selected } = offers;
  const selectedOffers = selected && { ...offers, ...selected, scope: "selected", resultCount: offers.count };
  return { offers, selectedOffers };
}
