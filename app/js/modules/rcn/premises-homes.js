import { asFiniteNumber, prepareRcnRecords } from "./records.js";

// Połówki bliźniaków i szeregówki sprzedane jako lokale. Kandydatów wybieramy z danych lokalu,
// a o domu przesądza mały budynek w ewidencji (isHomeBuilding).
const MIN_AREA = 80, MAX_BUILDING = 300;
export const PREMISES_HOME = "dom sprzedany jako lokal";

export const isHomeBuilding = found => found?.building > 0 && found.building < MAX_BUILDING;

// Zapytanie o lokale z tego samego obszaru i okresu. Filtry działki i budynku ich nie dotyczą.
export function premisesQuery(query) {
  const params = new URLSearchParams(query);
  for (const key of ["land_record_mode", "building_type", "right", "area_min", "area_max", "price_min", "price_max"]) params.delete(key);
  params.set("layer", "lokale");
  params.set("property_kind", "nieruchomoscLokalowa");
  params.set("function", "mieszkalna");
  return params;
}

export function homeCandidates(records, query) {
  const params = new URLSearchParams(query);
  const min = asFiniteNumber(params.get("price_min")), max = asFiniteNumber(params.get("price_max"));
  const rows = prepareRcnRecords(records, "lokale"), premises = new Map();
  for (const { transaction_id: act, local_id: id } of rows) premises.set(act, (premises.get(act) ?? new Set()).add(id));
  // Gdy Rejestr podaje tylko cenę aktu, bierzemy ją przy jednym mieszkaniu w akcie, tak jak przy gruncie zabudowanym.
  const priced = row => row.rate_class === "confirmed" ? !row.rate_multiple_premises
    : ["property_price", "transaction_price"].includes(row.rate_reason) && Boolean(row.transaction_id) && premises.get(row.transaction_id).size === 1;
  return rows.filter(row => priced(row)
    && row.function === "mieszkalna" && row.area >= MIN_AREA && Number(row.floor) === 1 && row.lat != null && row.lon != null
    && (min == null || row.rate_price >= min) && (max == null || row.rate_price <= max))
    .map(row => ({ ...row, layer: "dzialki", is_built_land: true, premises_home: true, price: row.rate_price, act_price_total_pln: null,
      building_area: row.area, building_area_complete: true, building_types: "mieszkalny", building_type_codes: ["mieszkalny"],
      building_count: null, act_buildings_count: null, area: null, act_parcels_area_total_m2: null, floor: null, function: PREMISES_HOME }));
}
