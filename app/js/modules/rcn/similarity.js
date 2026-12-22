import { asFiniteNumber } from "./records.js";
import { reportArea } from "./rates.js";
import { subjectLocationRequest, withSubjectDistance } from "./report-word-location.js";

const DEFAULT_WEIGHTS = { w_area: 50, w_location: 35, w_market: 15 };

function similarityWeights(params) {
  const weights = Object.entries(DEFAULT_WEIGHTS).map(([key, value]) => Math.max(0, asFiniteNumber(params[key]) ?? value));
  const total = weights.reduce((sum, value) => sum + value, 0) || 1;
  return weights.map(value => value / total * 100);
}

// Ten sam wzór, co _similar_transactions_scored w rcn-web-app, żeby ekran i raport Word podawały ten sam procent.
function similarity(row, area, params, [areaWeight, locationWeight, marketWeight]) {
  const lower = value => (value || "").toLowerCase();
  const subjectArea = asFiniteNumber(params.subject_area), street = lower(params.street), market = lower(params.market);
  const rowStreet = lower(row.street), distance = asFiniteNumber(row.distance_m);
  // Kolejność działań jak w usłudze, bo inna zmienia ostatnią cyfrę po zaokrągleniu.
  let penalty = areaWeight * (subjectArea && area ? Math.min(Math.abs(area - subjectArea) / Math.max(subjectArea, 1), 1) : 0.35);
  if (street) penalty += rowStreet.includes(street) || street.includes(rowStreet) ? 0 : locationWeight;
  else penalty += locationWeight * (distance == null ? 0.3 : Math.min(distance / 1500, 1));
  if (market && market !== "wszystkie" && lower(row.market) !== market) penalty += marketWeight;
  return Math.max(0, Math.min(100, 100 - penalty));
}

// Python zaokrągla dokładną połowę do parzystej cyfry, a toFixed zawsze w górę.
const oneDecimal = value => Number((value * 4 % 4 === 1 ? value - 0.05 : value).toFixed(1));

export function rankSimilar(rows, params, location, built) {
  const weights = similarityWeights(params), request = subjectLocationRequest(location, params);
  const measured = request?.nearby ? withSubjectDistance(rows, request.point) : rows;
  return rows.map((row, index) => [row, similarity(measured[index], asFiniteNumber(reportArea(row, built)), params, weights)])
    .sort(([, a], [, b]) => b - a)
    .map(([row, score]) => ({ ...row, similarity_score: oneDecimal(score) }));
}
