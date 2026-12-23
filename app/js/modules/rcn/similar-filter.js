import { asFiniteNumber } from "./records.js";

const positive = value => {
  const number = asFiniteNumber(value);
  return number > 0 ? number : null;
};

// Dopóki użytkownik sam nie wybierze sposobu, domy o znanej powierzchni porównawczej są zawężane tolerancją (domyślnie ±20%).
export const areaFilterMode = (chosen, unitArea) => chosen ?? (unitArea > 0 ? "tolerance" : "all");

// Po wybraniu jednostki porównawczej filtr dotyczy jej powierzchni, a nie działki.
// Tolerancja potrzebuje tej samej powierzchni po obu stronach, więc bez danych własnej nieruchomości porównuje działki.
export function filterByArea(rows, { mode, min, max, tolerance, subjectArea, unit, unitArea, awaiting = () => false }) {
  let from = null, to = null, byUnit = false;
  if (mode === "range") {
    [from, to, byUnit] = [positive(min), positive(max), Boolean(unit) && unit !== "none"];
  } else if (mode === "tolerance") {
    const subject = positive(unitArea) ?? positive(subjectArea), share = (positive(tolerance) ?? 20) / 100;
    if (subject) [from, to, byUnit] = [subject * (1 - share), subject * (1 + share), positive(unitArea) != null];
  }
  if (from == null && to == null) return rows;
  return rows.filter(row => {
    // Dom czekający na kondygnacje zostaje na liście (poza statystykami), żeby można było wpisać je ręcznie.
    if (byUnit && awaiting(row)) return true;
    const area = positive(byUnit ? row.rate_area : row.area);
    return area != null && (from == null || area >= from) && (to == null || area <= to);
  });
}
