const streets = ["ul. Żurawia", "ul. Łąkowa", "ul. Świerkowa", "ul. Źródlana"];
const city = "Żółte Łąki";

export const exportLocation = {
  version: "2", source: "start", kind: "miejscowosc", match: "exact",
  voivodeship: { code: "02", name: "dolnośląskie" },
  powiat: { code: "0201", name: "Powiat testowy" },
  gmina: { terc7: "0201011", name: city, kind: 1 },
  place: { simc7: "0101001", terc7: "0201011", name: city },
  point: { lat: 51.14, lon: 16.97, crs: "EPSG:4326", role: "place" },
};

export const fixtureExpected = {
  classes: [8, 32, 8],
  base: { count: 8, median: 7875, mean: 7875, min: 7000, max: 8750 },
  expanded: { count: 40, median: 10437.5, mean: 10325, min: 7000, max: 12875 },
  allOffers: { count: 12, median: 10190, mean: 10190, totalMedian: 624205, totalMean: 627355 },
  selectedOffers: { count: 4, median: 10010, mean: 10055, totalMedian: 599785, totalMean: 608792.5 },
};
export const selectedOfferIds = [0, 2, 7, 10];

export function rcnExportRecords() {
  return Array.from({ length: 48 }, (_, index) => {
    const confirmed = index < 8, mixed = index >= 40;
    const rate = confirmed ? 7000 + index * 250 : 9000 + (index - 8) * 125;
    const area = 44 + (index * 7) % 46 + (index % 2 ? 0.5 : 0);
    const price = rate * area;
    const date = new Date(Date.UTC(2025, Math.floor(index / 4), 5 + (index % 4) * 5));
    const street = streets[index % streets.length];
    const record = {
      city, street, address: city + ", " + street + " " + (11 + index),
      date: date.toISOString().slice(0, 10), layer: "lokale", function: "mieszkalna", right: "wlasnosc",
      transaction_id: "FIKCYJNY-AKT-" + (index + 1), local_id: "FIKCYJNY-LOKAL-" + (index + 1),
      ownership_share: "1/1", floor: index % 6, unit_number: String(2 + index % 11),
      market: index % 3 ? "wtorny" : "pierwotny", rooms: 2 + index % 3,
      area, price, price_m2: rate, nier_cena_brutto: price,
      price_source: confirmed ? "lok_cena_brutto" : "nier_cena_brutto",
      lat: 51.14 + Math.sin(index * 2.4) * .0049,
      lon: 16.97 + Math.cos(index * 2.4) * .0070,
    };
    if (confirmed) Object.assign(record, {
      lok_cena_brutto: price, act_price_total_pln: price, act_rate_price_pln: price, act_rate_area_m2: area,
      unit_price_basis: "component_price", act_rate_status: "confirmed", act_price_scope: "single_component",
      act_components_complete: true, transaction_scope_complete: true, act_has_mixed_components: false,
      act_premises_count: 1, act_premises_area_total_m2: area, act_buildings_count: 0, act_parcels_count: 0,
    });
    if (mixed) Object.assign(record, {
      act_rate_status: "excluded", act_rate_reason: "mixed_act", act_has_mixed_components: true,
      act_price_scope: "mixed", act_price_total_pln: price * 2,
    });
    return record;
  });
}

export function rcnSearchFixture() {
  const records = rcnExportRecords();
  return { records, diagnostics: { pobrano_zrodlo: records.length, po_filtrach_ogolnych: records.length,
    po_iqr: records.length, source_label: "dane testowe",
    audit_stages: [{ stage: "Fikstura lokali", before: records.length, after: records.length, removed: 0 }] } };
}

export function offersExportFixture() {
  const portals = ["Morizon", "Gratka", "Domiporta", "Nieruchomości-online", "Adresowo"];
  const offers = Array.from({ length: 12 }, (_, index) => {
    const priceM2 = 9200 + index * 180;
    const area = 53 + index * 1.5;
    return {
      locality: city, street: streets[index % streets.length] + " " + (80 + index),
      type: "mieszkanie", source: portals[index % portals.length],
      url: "https://example.com/fikcyjna-oferta-" + (index + 1), area, price: area * priceM2, priceM2,
    };
  });
  const sources = portals.map(portal => {
    const acceptedAfterDedup = offers.filter(row => row.source === portal).length;
    return { portal, filtered: acceptedAfterDedup, acceptedAfterDedup, fetched: true, httpStatus: 200 };
  });
  return { offers, sources, location: city, propertyType: "mieszkanie", radius: 0,
    beforeCrossDedup: offers.length, duplicatesRemoved: 0, unique: offers.length };
}
