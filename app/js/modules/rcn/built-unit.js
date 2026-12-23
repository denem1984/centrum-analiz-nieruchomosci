import { isHomeBuilding } from "./premises-homes.js";
import { asFiniteNumber, classify, yearGroups } from "./records.js";

// Wspólna jednostka porównawcza dla gruntu zabudowanego.
export const WALL_FACTOR = 0.8;
// Dom z jedną kondygnacją: 100% powierzchni zabudowy. Wyższy: powierzchnia zabudowy × kondygnacje × 0,8.
export const storeyFactor = floors => Math.max(1, floors * WALL_FACTOR);

// Przy „none” porównuje się same ceny całych transakcji, więc stawką jest cena.
export const BUILT_UNITS = Object.freeze({
  none: { label: "brak, ceny całych transakcji", short: "" },
  usable: { label: "powierzchnia użytkowa", short: "pow. użytkowej" },
  footprint: { label: "powierzchnia zabudowy, domy z jedną kondygnacją", short: "pow. zabudowy" },
  converted: { label: "powierzchnia zabudowy, powyżej 1 kondygnacji × kondygnacje × 0,8", short: "pow. przeliczonej" },
});

const positive = (value) => {
  const number = asFiniteNumber(value);
  return number > 0 ? number : null;
};

// Liczba kondygnacji wpisana ręcznie zostaje przy transakcji także po ponownym wyszukaniu.
export function transactionKey(row) {
  // Jeden akt może obejmować kilka domów sprzedanych jako lokale.
  if (row.premises_home) return row.transaction_id + "|" + row.local_id;
  return String(row.transaction_id || row.local_id || row.id || "");
}

export function footprintArea(row) {
  const count = asFiniteNumber(row.building_count);
  return count > 0 && asFiniteNumber(row.building_footprint_count) === count ? positive(row.building_footprint_area) : null;
}

const buildingTypes = row => String(row.building_types ?? "").split(/[,;]/).map(type => type.trim()).filter(Boolean);
export const includesHome = row => buildingTypes(row).includes("mieszkalny");

// Dom z garażem, budynkiem gospodarczym lub innym niemieszkalnym w jednym akcie.
export function hasOtherBuildings(row) {
  return asFiniteNumber(row.building_count) > 1 && buildingTypes(row).length > 1 && includesHome(row);
}

export function usableArea(row) {
  return positive(row.act_buildings_area_total_m2)
    ?? (row.building_area_complete === true ? positive(row.building_area) : null);
}

// Przy kilku budynkach jest to średnia ważona powierzchnią zabudowy.
function sourceFloors(row, footprint) {
  const total = row.building_estimated_area_complete === true ? positive(row.building_estimated_area) : null;
  return total && footprint ? Math.round(total / footprint * 100) / 100 : null;
}

// found zawiera dane domów z ewidencji: powierzchnię zabudowy, kondygnacje i położenie.
export function applyBuiltUnit(rows, unit, { floors = new Map(), found = new Map() } = {}) {
  const result = [];
  for (const source of rows) {
    const row = { ...source, built_unit: unit };
    const house = found.get(transactionKey(row));
    // Dom sprzedany jako lokal ma w Rejestrze tylko powierzchnię użytkową.
    if (row.premises_home && !(unit === "usable" && isHomeBuilding(house))) continue;
    const mixed = hasOtherBuildings(row);
    if (house?.lat && (row.lat == null || row.lon == null)) Object.assign(row, { lat: house.lat, lon: house.lon });
    if (house?.footprint && (!footprintArea(row) || mixed && ["footprint", "converted"].includes(unit))) {
      Object.assign(row, { building_footprint_area: house.footprint, building_footprint_count: row.building_count });
    }
    const footprint = footprintArea(row);
    // Kondygnacje pochodzą tylko z wpisu użytkownika, Rejestru albo ewidencji. Bez danych pole zostaje puste.
    row.building_floors = positive(floors.get(transactionKey(row))) ?? (mixed ? null : sourceFloors(row, footprint))
      ?? positive(house?.floors);
    const base = unit === "usable" ? usableArea(row) : footprint;
    if (!base && unit !== "none") continue;
    result.push(row);
    if (row.rate_class === "excluded") continue;
    const price = positive(row.act_price_total_pln) ?? positive(row.price);
    if (unit === "none") {
      if (price) classify(row, "confirmed", "", price, { price, area: null, act: true });
      else classify(row, "excluded", "invalid_price");
      continue;
    }
    // Zabudowa razem z garażem nie jest tą samą jednostką co zabudowa samego domu.
    if (unit === "footprint" && mixed && !house?.footprint) classify(row, "unconfirmed", "house_unknown");
    else if (unit !== "usable" && !row.building_floors) classify(row, "unconfirmed", "floors_unknown");
    else if (unit === "footprint" && row.building_floors > 1) classify(row, "excluded", "multi_storey");
    else if (!price) classify(row, "excluded", "invalid_price");
    else {
      const area = unit === "converted" ? base * storeyFactor(row.building_floors) : base;
      classify(row, "confirmed", "", price / area, { price, area, act: !row.premises_home });
    }
  }
  return result;
}

// Domy, którym trzeba dopisać kondygnacje, stoją na początku listy. Kolejność pozostałych się nie zmienia.
export function missingFloorsFirst(rows, skipped = () => false) {
  const missing = row => row.rate_reason === "floors_unknown" && !skipped(row);
  return [...rows.filter(missing), ...rows.filter(row => !missing(row))];
}

// Skrajne ceny (np. 1 zł) są wyłączane ze statystyk; skala logarytmiczna, bo ceny różnią się wielokrotnie.
export function excludeExtremes(rows, value) {
  const measured = rows.filter(row => row.rate_class !== "excluded" && value(row) > 0);
  if (measured.length < 10) return rows;
  const limits = yearGroups(measured).map(({ members, base }) => {
    const logs = base.map(row => Math.log(value(row))).sort((a, b) => a - b);
    const quantile = q => logs[Math.round((logs.length - 1) * q)];
    const low = quantile(0.25), high = quantile(0.75), margin = 1.5 * (high - low);
    return { members, from: low - margin - 1e-9, to: high + margin + 1e-9 };
  });
  for (const { members, from, to } of limits) {
    for (const row of members) {
      const log = Math.log(value(row));
      if (log >= from && log <= to) continue;
      classify(row, "excluded", "extreme_price");
      row.price_m2 = row.building_price_m2 = row.land_price_m2_aux = null;
      row.analysis_included = false;
    }
  }
  return rows;
}

// Ta sama jednostka dla nieruchomości analizowanej. missing wskazuje wymagane, puste pola.
export function subjectUnit(unit, { usable, footprint, floors }) {
  const needed = { usable: { usable }, footprint: { footprint, floors }, converted: { footprint, floors } }[unit];
  const missing = Object.keys(needed ?? {}).filter(key => !positive(needed[key]));
  // Sama powierzchnia zabudowy porównuje tylko domy z jedną kondygnacją, także mój.
  if (unit === "footprint" && positive(floors) > 1) return { area: null, missing, multiStorey: true };
  if (!needed || missing.length) return { area: null, missing };
  const area = unit === "usable" ? Number(usable) : unit === "footprint" ? Number(footprint)
    : Number(footprint) * storeyFactor(Number(floors));
  return { area, missing };
}
