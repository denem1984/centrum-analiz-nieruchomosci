import { normalizeQuery } from "../../location/normalize.js";

const slug = (value) => normalizeQuery(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const administrativeName = (value) => slug(value).replace(/^(?:powiat|wojewodztwo|woj)-/, "");
const componentType = /^(?:mieszkanie|apartament|kawalerka|dom|dzialka|grunt|lokal|hala|magazyn|biuro|budynek|obiekt|hotel|pensjonat|garaz|miejsce|pawilon|gastronomia|inne|inny|pozostala-nieruchomosc|nieruchomosc-komercyjna)(?:-(?:wolnostojacy|jednorodzinny|szeregowy|blizniak|budowlana|inwestycyjna|rekreacyjna|rolna|siedliskowa|lesna|rod|uzytkowy|handlowy|uslugowy|biurowy|gastronomiczny|przemyslowy|magazyn|pensjonat|parkingowe|miejsce-parkingowe))*(?:-|$)/;

function prefix(value, head) {
  return Boolean(head && (value === head || value.startsWith(head + "-")));
}

function offerCity(value) {
  return slug(typeof value === "string" ? value.split(/,|\s+(?:ul|al|pl)\.\s+/i)[0] : "");
}

function codesDiffer(left, right, commune = false) {
  const valid = commune ? /^\d{6,7}$/ : /^\d{7}$/;
  if (!valid.test(left) || !valid.test(right)) return false;
  const length = Math.min(String(left).length, String(right).length);
  return String(left).slice(0, length) !== String(right).slice(0, length);
}

function contradictsPlace(record, place) {
  return codesDiffer(record.simc, place.simc) || codesDiffer(record.teryt, place.teryt, true)
    || [ [record.wojewodztwo || record.province || record.voivodeship, place.wojewodztwo],
         [record.powiat || record.county, place.powiat] ].some(([given, expected]) =>
      given && expected && administrativeName(given) !== administrativeName(expected));
}

export function searchLocationConflicts(data, place, exact) {
  const reported = data.resolvedLocation;
  if (reported && contradictsPlace(reported, place)) return true;
  return Boolean(exact && ((reported?.name && slug(reported.name) !== slug(place.name))
    || (typeof data.location === "string" && data.location.trim() && slug(data.location) !== slug(place.name))));
}

function addressSegment(url, commercial) {
  if (!url) return null;
  const { hostname, pathname } = new URL(url);
  const domain = hostname.replace(/^www\./, "");
  const online = /^([a-z0-9-]+)\.nieruchomosci-online\.pl$/i.exec(domain);
  if (online) return { segment: online[1], domain };
  if (domain === "adresowo.pl") {
    const offer = /^\/o\/([^/]+)\/?$/i.exec(pathname);
    return { segment: listingLocality(offer?.[1]), domain };
  }
  if (!commercial) return null;
  const match = domain === "morizon.pl" ? /^\/oferta\/([^/]+)\/?$/i.exec(pathname)
    : domain === "domiporta.pl" ? /^\/nieruchomosci\/([^/]+)\/\d+\/?$/i.exec(pathname)
    : domain === "gratka.pl" ? /^\/nieruchomosci\/([^/]+)\/ob\/\d+\/?$/i.exec(pathname)
    : null;
  return ["morizon.pl", "domiporta.pl", "gratka.pl", "nieruchomosci-online.pl"].includes(domain)
    ? { segment: listingLocality(match?.[1]), domain } : null;
}

function listingLocality(value) {
  if (!value) return "";
  try {
    const path = slug(decodeURIComponent(value)).replace(/^(?:sprzedaz|sprzedam|wynajem)-/, "");
    const type = componentType.exec(path);
    return type ? path.slice(type[0].length) : "";
  } catch {
    return "";
  }
}

function describesCity(evidence, city, place) {
  if (!evidence || !city) return false;
  const { segment, domain } = evidence;
  if (domain.endsWith(".nieruchomosci-online.pl")) {
    const county = administrativeName(place.powiat);
    return segment === city || Boolean(county && segment === city + "-" + county);
  }
  if (prefix(segment, city)) return true;
  const county = administrativeName(place.powiat);
  return Boolean(domain === "morizon.pl" && county && prefix(segment, county + "-" + city));
}

export function offerLocationStatus(offer, url, place, query, source) {
  const exact = query.radius === 0 || source?.radiusSupported === false
    || (source?.appliedRadius != null && Number(source.appliedRadius) === 0);
  const city = slug(place.name);
  const locality = offerCity(offer.locality || offer.location);
  const commercial = ["Lokal użytkowy", "Nieruchomość komercyjna"].includes(query.propertyType);
  const evidence = addressSegment(url, commercial);
  if (commercial && source?.locationMethod === "listing-location") {
    const distance = offer.distanceKm;
    const listingLink = evidence && (evidence.domain.endsWith(".nieruchomosci-online.pl")
      ? /\.html$/i.test(new URL(url).pathname)
      : evidence.domain === "adresowo.pl" ? /^\/o\/[^/]+\/?$/.test(new URL(url).pathname)
        : /^\/(?:oferta|nieruchomosci)\/[^/]+(?:\/(?:ob\/)?\d+)?\/?$/.test(new URL(url).pathname));
    if (!listingLink || offer.locationVerified !== true || !locality
      || typeof distance !== "number" || !Number.isFinite(distance) || distance < 0) return "unverified";
    if (distance > query.radius) return "outside";
    if (query.radius === 0 && (locality !== city || contradictsPlace(offer, place))) return "outside";
    return "accepted";
  }
  if (!exact) {
    // Usługa podaje odległość między punktami miejscowości.
    if (offer.locationVerified === true && Number.isFinite(offer.distanceKm)) {
      return offer.distanceKm <= query.radius ? "accepted" : "outside";
    }
    // Older sources supply a radius only for their search pages, with no row coordinates.
    // Still catch a conflict between the advertised locality and a locality in the offer URL.
    return evidence && locality && !describesCity(evidence, locality, place)
      && !(prefix(locality, city) && describesCity(evidence, city, place)) ? "outside" : "accepted";
  }
  if (contradictsPlace(offer, place)) return "outside";
  const linkMatches = describesCity(evidence, city, place);
  if (locality && locality !== city && !(prefix(locality, city) && linkMatches)) return "outside";
  if (evidence?.domain.endsWith(".nieruchomosci-online.pl") && !linkMatches) return "outside";
  if (evidence && !linkMatches) return "unverified";
  if (!locality && !linkMatches) return "unverified";
  return "accepted";
}
