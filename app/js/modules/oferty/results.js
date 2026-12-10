import { numberFormat } from "./client.js";
import { offerLocationStatus, searchLocationConflicts } from "./scope.js";

function numberOrNull(value) {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positiveOrNull(value) {
  const number = numberOrNull(value);
  return number > 0 ? number : null;
}

function count(value) {
  const number = numberOrNull(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function externalLink(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function sourceKey(value) {
  return typeof value === "string" ? value.normalize("NFC").trim().toLowerCase() : "";
}

export function normalizeResults(data, query, resolved) {
  const sourceRows = Array.isArray(data.sources) ? data.sources : [];
  const portalStatus = new Map();
  for (const source of sourceRows) {
    const key = sourceKey(source?.portal || source?.source);
    if (key && !portalStatus.has(key)) portalStatus.set(key, source);
  }
  const checkedLocation = sourceRows.some((source) => source?.locationMethod === "listing-location");
  const wrongSearchScope = searchLocationConflicts(data, resolved, query.radius === 0 || checkedLocation);
  const locationSkipped = { outside: 0, unverified: 0 };
  const skippedBySource = new Map();
  const beforeLocationBySource = new Map();
  const candidates = data.offers.filter((offer) => offer && typeof offer === "object" && !Array.isArray(offer));
  const offers = [];
  for (const offer of candidates) {
    const source = offer.source || offer.portal || "";
    const key = sourceKey(source);
    const url = externalLink(offer.url);
    beforeLocationBySource.set(key, (beforeLocationBySource.get(key) ?? 0) + 1);
    const status = wrongSearchScope ? "outside" : offerLocationStatus(offer, url, resolved, query, portalStatus.get(key));
    if (status !== "accepted") {
      locationSkipped[status]++;
      skippedBySource.set(key, (skippedBySource.get(key) ?? 0) + 1);
      continue;
    }
    offers.push({
      id: offers.length,
      type: offer.type || data.propertyType || query.propertyType,
      location: [offer.locality, offer.street].filter(Boolean).join(", ") || offer.location || "",
      source, url,
      price: positiveOrNull(offer.price),
      area: positiveOrNull(offer.area),
      priceM2: positiveOrNull(offer.priceM2),
    });
  }
  const bySource = new Map();
  for (const offer of offers) {
    const key = sourceKey(offer.source);
    bySource.set(key, (bySource.get(key) ?? 0) + 1);
  }

  const sources = [];
  const seen = new Set();
  let totalInternal = 0;
  let totalBackendDiscarded = 0;
  let totalAttributed = 0;
  for (const source of sourceRows) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    const name = source.portal || source.source;
    const key = sourceKey(name);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);

    const accepted = key ? (bySource.get(key) ?? 0) : null;
    const beforeLocation = key ? (beforeLocationBySource.get(key) ?? 0) : null;
    const beforeCross = count(source.filtered);
    const reportedCross = count(source.crossPortalDuplicatesRemoved);
    const cross = reportedCross ?? (beforeCross !== null && beforeLocation !== null && beforeCross >= beforeLocation
      ? beforeCross - beforeLocation : null);
    const reportedInternal = count(source.internalDuplicatesRemoved);
    // This older response reports the same cross-portal removals under both names.
    const legacyAlias = data.version === "0.9.0-portal-location-resolution"
      && reportedInternal === reportedCross && !source.internalDuplicateReasons;
    const internal = legacyAlias ? 0 : reportedInternal;
    totalInternal += internal ?? 0;
    totalAttributed += accepted ?? 0;

    const discardedByBackend = (count(source.outsideLocation) ?? 0) + (count(source.unknownLocation) ?? 0);
    totalBackendDiscarded += discardedByBackend;
    locationSkipped.outside += count(source.outsideLocation) ?? 0;
    locationSkipped.unverified += count(source.unknownLocation) ?? 0;
    const status = count(source.httpStatus);
    const appliedRadius = numberOrNull(source.appliedRadius);
    sources.push({
      name: key ? name.trim() : "Źródło",
      filtered: beforeCross === null ? null : beforeCross + (internal ?? 0) + discardedByBackend,
      duplicates: cross === null && internal === null ? null : (cross ?? 0) + (internal ?? 0),
      accepted, locationSkipped: (skippedBySource.get(key) ?? 0) + discardedByBackend,
      radiusCoverage: source.radiusCoverage === "partial" ? "partial" : null,
      failed: Boolean(source.error) || source.fetched === false || status >= 400,
      appliedRadius: appliedRadius >= 0 && appliedRadius !== null ? appliedRadius : null,
      radiusSupported: source.radiusSupported !== false,
    });
  }

  const totals = (key) => sources.some((source) => source[key] !== null)
    ? sources.reduce((sum, source) => sum + (source[key] ?? 0), 0)
    : null;
  const beforeCross = count(data.beforeCrossDedup);
  const cross = count(data.duplicatesRemoved);
  const countWarnings = [];
  const unassigned = offers.length - totalAttributed;
  if (unassigned > 0) {
    countWarnings.push("Oferty bez dopasowanego statusu portalu: " + numberFormat.format(unassigned)
      + ". Dlatego suma przyjętych według źródeł jest niższa od liczby ofert w tabeli.");
  }
  const reportedUnique = count(data.unique);
  if (reportedUnique !== null && reportedUnique !== candidates.length) {
    countWarnings.push("Liczba ofert zgłoszona przez usługę różni się od liczby przekazanych wierszy.");
  }

  return {
    offers, sources, location: resolved.name, locationSkipped, wrongSearchScope,
    propertyType: data.propertyType || query.propertyType,
    radius: query.radius, filterLabel: query.filterLabel,
    filtered: beforeCross !== null ? beforeCross + totalInternal + totalBackendDiscarded : totals("filtered"),
    duplicates: cross !== null ? cross + totalInternal : totals("duplicates"),
    accepted: offers.length, countWarnings,
  };
}

const collator = new Intl.Collator("pl", { numeric: true, sensitivity: "base" });

export function sortOffers(offers, key, direction) {
  if (!key) return offers;
  return [...offers].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    const aMissing = av == null || av === "";
    const bMissing = bv == null || bv === "";
    if (aMissing || bMissing) return Number(aMissing) - Number(bMissing);
    return direction * (typeof av === "number" && typeof bv === "number" ? av - bv : collator.compare(av, bv));
  });
}

export function comparison(offers, price, area) {
  const rates = offers.map((offer) => positiveOrNull(offer.priceM2)).filter((rate) => rate !== null);
  const mean = rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : null;
  const amount = positiveOrNull(price);
  const size = positiveOrNull(area);
  const rate = amount !== null && size !== null ? positiveOrNull(amount / size) : null;
  const difference = mean !== null && rate !== null ? (rate / mean - 1) * 100 : null;
  return { mean, count: rates.length, rate, difference: Number.isFinite(difference) ? difference : null };
}

export function formatOfferNumber(value, unit = "") {
  return value == null ? "—" : numberFormat.format(value) + unit;
}

const offerPlural = new Intl.PluralRules("pl");

export function offerCount(count, accusative = false) {
  const category = offerPlural.select(count);
  const noun = category === "one" ? (accusative ? "ofertę" : "oferta") : category === "few" ? "oferty" : "ofert";
  return formatOfferNumber(count) + " " + noun;
}
