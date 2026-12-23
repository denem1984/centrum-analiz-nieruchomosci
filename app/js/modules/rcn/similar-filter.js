import { asFiniteNumber } from "./records.js";

const positive = value => {
  const number = asFiniteNumber(value);
  return number > 0 ? number : null;
};

// Dopóki użytkownik sam nie wybierze sposobu, domy o znanej powierzchni porównawczej są zawężane tolerancją (domyślnie ±20%).
export const areaFilterMode = (chosen, unitArea) => chosen ?? (unitArea > 0 ? "tolerance" : "all");

// Domy (podana jednostka) filtruje wyłącznie powierzchnia porównawcza, nigdy działka.
export function filterByArea(rows, { mode, min, max, tolerance, subjectArea, unit, unitArea, awaiting = () => false }) {
  const byUnit = Boolean(unit);
  let from = null, to = null;
  if (mode === "range") {
    [from, to] = [positive(min), positive(max)];
  } else if (mode === "tolerance") {
    const subject = positive(byUnit ? unitArea : subjectArea), share = (positive(tolerance) ?? 20) / 100;
    if (subject) [from, to] = [subject * (1 - share), subject * (1 + share)];
  }
  if (from == null && to == null) return rows;
  return rows.filter(row => {
    // Dom czekający na kondygnacje zostaje na liście (poza statystykami), żeby można było wpisać je ręcznie.
    if (byUnit && awaiting(row)) return true;
    const area = positive(byUnit ? row.rate_area : row.area);
    return area != null && (from == null || area >= from) && (to == null || area <= to);
  });
}
