import { offersPlace, offerType } from "../../location/market-report.js";
import { normalizeQuery } from "../../location/normalize.js";
import { normalizeResults, offerCount } from "../oferty/results.js";

const MIN_OFFERS = 3;

// Oferty dotyczą całej miejscowości i nie podają rynku ani przeznaczenia,
// więc przy takich zawężeniach transakcji nie ma ich z czym porównać.
const NARROWED = ["street", "market", "land_use", "plan_use", "plan_group"];

// Miejscowość i rodzaj ofert odpowiadające transakcjom albo null.
export function offersTarget(location, params, unit) {
  const propertyType = offerType(params);
  // Portale podają powierzchnię użytkową domu, nie zabudowy.
  if (!location || !propertyType || unit === "footprint" || (params.area_mode ?? "none") !== "none"
    || NARROWED.some(key => params[key])) return null;
  const place = offersPlace(location), gmina = location.canonicalGmina ?? location.gmina;
  if (params.area_admin_level === "gmina") {
    // Miasto, które jest całą gminą. Gmina z wieloma miejscowościami nie ma jednego zbioru ofert.
    if (gmina?.terc7.at(-1) !== "1" || params.gmina_teryt6 !== gmina.terc7.slice(0, 6)) return null;
    return { propertyType, place: { name: gmina.name, teryt: gmina.terc7, gmina: gmina.name, powiat: location.powiat.name, wojewodztwo: location.voivodeship.name,
      simc: place && normalizeQuery(place.name) === normalizeQuery(gmina.name) ? place.simc : "" } };
  }
  return place && normalizeQuery(params.city) === normalizeQuery(place.name) && params.teryt === place.teryt.slice(0, 6)
    ? { propertyType, place } : null;
}

// Powierzchnia od 0 do 200 000 m²: jedno pobranie wystarcza dla każdego zakresu wybranego w analizie.
export async function fetchOffers(client, { propertyType, place }, signal) {
  const query = { propertyType, radius: 0, area: 100_000, tolerance: 100 };
  return normalizeResults(await client.search(query, place, signal), query, place).offers;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Mediana ofert wobec mediany transakcji, dla tej samej jednostki i tego samego zakresu powierzchni.
export function offersGap(offers, { records, active, unit }, areaOf) {
  const whole = unit === "none";
  let from = 0, to = Infinity;
  if (!whole) {
    const areas = records.map(areaOf).filter(area => area > 0);
    if (!areas.length) return null;
    [from, to] = areas.reduce(([low, high], area) => [Math.min(low, area), Math.max(high, area)], [Infinity, 0]);
  }
  const prices = offers.filter(({ area }) => whole || area >= from && area <= to)
    .map(offer => whole ? offer.price : offer.priceM2).filter(price => price > 0);
  if (prices.length < MIN_OFFERS || !(active.median > 0)) return null;
  const offered = median(prices);
  return { count: prices.length, median: offered, base: active.median, difference: offered / active.median - 1, whole };
}

const amount = (value, whole) => value.toLocaleString("pl-PL", { maximumFractionDigits: value < 1000 ? 2 : 0, useGrouping: "always" }) + (whole ? " zł" : " zł/m²");
const percent = value => Math.round(Math.abs(value) * 100);

export const gapMedians = ({ median, base, whole }) => amount(median, whole) + " / " + amount(base, whole);

export const gapFact = gap => {
  const change = percent(gap.difference);
  return (change ? (gap.difference > 0 ? "+" : "−") + change + "%" : "0%")
    + " · mediana ofert " + amount(gap.median, gap.whole) + " (" + offerCount(gap.count) + "), mediana transakcji " + amount(gap.base, gap.whole);
};

export function gapSentence(gap) {
  const change = percent(gap.difference);
  return " Mediana cen ofertowych w tej miejscowości wynosi " + amount(gap.median, gap.whole) + " (" + offerCount(gap.count) + ") i jest "
    + (change ? "o " + change + "% " + (gap.difference > 0 ? "wyższa od" : "niższa od") : "równa") + (change ? " mediany" : " medianie") + " cen transakcji (" + amount(gap.base, gap.whole) + ").";
}
