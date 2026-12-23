import { asFiniteNumber } from "./records.js";
import { reportArea } from "./rates.js";
import { subjectLocationRequest, withSubjectDistance } from "./report-word-location.js";

const DEFAULT_WEIGHTS = { w_area: 60, w_location: 40 };
const enteredWeights = params => Object.entries(DEFAULT_WEIGHTS).map(([key, value]) => Math.max(0, asFiniteNumber(params[key]) ?? value));

// Rynek zawęża filtr, więc nie różnicuje wyników. Usługa sama dopisałaby mu 15%, dlatego dostaje jawne zero.
export function serviceWeights(params) {
  const [area, location] = enteredWeights(params).map(String);
  return { ...params, w_area: area, w_location: location, w_market: "0" };
}

export function similarityWeights(params) {
  const weights = enteredWeights(params);
  const total = weights.reduce((sum, value) => sum + value, 0) || 1;
  return weights.map(value => value / total * 100);
}

// Ten sam wzór, co _similar_transactions_scored w rcn-web-app, żeby ekran i raport Word podawały ten sam procent.
function similarity(row, area, subjectArea, params, [areaWeight, locationWeight]) {
  const lower = value => (value || "").toLowerCase();
  const street = lower(params.street);
  const rowStreet = lower(row.street), distance = asFiniteNumber(row.distance_m);
  // Kolejność działań jak w usłudze, bo inna zmienia ostatnią cyfrę po zaokrągleniu.
  let penalty = areaWeight * (subjectArea && area ? Math.min(Math.abs(area - subjectArea) / Math.max(subjectArea, 1), 1) : 0.35);
  if (street) penalty += rowStreet.includes(street) || street.includes(rowStreet) ? 0 : locationWeight;
  else penalty += locationWeight * (distance == null ? 0.3 : Math.min(distance / 1500, 1));
  return Math.max(0, Math.min(100, 100 - penalty));
}

// Python zaokrągla dokładną połowę do parzystej cyfry, a toFixed zawsze w górę.
const oneDecimal = value => Number((value * 4 % 4 === 1 ? value - 0.05 : value).toFixed(1));

// Po wybraniu jednostki porównawczej unitArea zastępuje powierzchnię gruntu, tak samo dla obu stron porównania.
export function rankSimilar(rows, params, location, built, unitArea = null) {
  const subjectArea = unitArea ?? asFiniteNumber(params.subject_area);
  const area = row => asFiniteNumber(unitArea ? row.rate_area : reportArea(row, built));
  const weights = similarityWeights(params), request = subjectLocationRequest(location, params);
  const measured = request?.nearby ? withSubjectDistance(rows, request.point) : rows;
  return rows.map((row, index) => [row, similarity(measured[index], area(row), subjectArea, params, weights)])
    .sort(([, a], [, b]) => b - a)
    .map(([row, score]) => ({ ...row, similarity_score: oneDecimal(score) }));
}
