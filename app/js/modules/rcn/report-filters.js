import { reportNumber } from "../../location/combined-report.js";
import { HOME_BUILDINGS } from "./price-chart.js";
import { areaRange, positive } from "./similar-filter.js";

const span = ([from, to], unit) => from != null && to != null ? reportNumber(from) + " – " + reportNumber(to, unit)
  : from != null ? "od " + reportNumber(from, unit) : to != null ? "do " + reportNumber(to, unit) : "";
const named = (name, text) => text && name + " " + text;
const narrower = (pick, ...values) => values.some(value => value != null) ? pick(...values.filter(value => value != null)) : null;

// Filtry, które zawęziły próbę w raporcie. Okres, obszar i przeznaczenie mają tam własne wiersze.
export function filtersText(params, { unit, unitArea, label }) {
  const similar = params.similar_mode === "true" && unit !== "none";
  const [from, to] = similar ? areaRange({ mode: params.subject_area_filter_mode, min: params.subject_area_min, max: params.subject_area_max,
    tolerance: params.area_tolerance, subjectArea: params.subject_area, unit, unitArea }) : [null, null];
  const area = [narrower(Math.max, from, positive(params.area_min)), narrower(Math.min, to, positive(params.area_max))];
  const choice = id => params[id] ? label(id, params[id]) : "";
  const buildings = params.land_record_mode !== "built_land" || params.building_type === HOME_BUILDINGS ? ""
    : params.building_type ? named("budynki:", choice("building_type")) : "wszystkie rodzaje budynków";
  return [
    named(unit ? "powierzchnia porównawcza" : "powierzchnia", span(area, " m²")),
    named("cena", span([positive(params.price_min), positive(params.price_max)], " zł")),
    similar && named("stawka", span([positive(params.price_m2_min), positive(params.price_m2_max)], " zł/m²")),
    choice("market"), choice("right"), named("użytek:", choice("land_use")), buildings,
  ].filter(Boolean).join("; ");
}
