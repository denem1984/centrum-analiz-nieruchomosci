import { asFiniteNumber } from "./records.js";

export const positive = value => {
  const number = asFiniteNumber(value);
  return number > 0 ? number : null;
};

// Dopóki użytkownik sam nie wybierze sposobu, domy o znanej powierzchni porównawczej są zawężane tolerancją (domyślnie ±20%).
export const areaFilterMode = (chosen, unitArea) => chosen ?? (unitArea > 0 ? "tolerance" : "all");

// Domy (podana jednostka) filtruje wyłącznie powierzchnia porównawcza, nigdy działka.
export function areaRange({ mode, min, max, tolerance, subjectArea, unit, unitArea }) {
  if (mode === "range") return [positive(min), positive(max)];
  const subject = mode === "tolerance" ? positive(unit ? unitArea : subjectArea) : null, share = (positive(tolerance) ?? 20) / 100;
  return subject ? [subject * (1 - share), subject * (1 + share)] : [null, null];
}

export function filterByArea(rows, { awaiting = () => false, ...options }) {
  const byUnit = Boolean(options.unit), [from, to] = areaRange(options);
  if (from == null && to == null) return rows;
  return rows.filter(row => {
    // Dom czekający na kondygnacje zostaje na liście (poza statystykami), żeby można było wpisać je ręcznie.
    if (byUnit && awaiting(row)) return true;
    const area = positive(byUnit ? row.rate_area : row.area);
    return area != null && (from == null || area >= from) && (to == null || area <= to);
  });
}
