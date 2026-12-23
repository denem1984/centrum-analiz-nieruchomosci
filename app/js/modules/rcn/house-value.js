// Weryfikacja wartości domu: najbliższe transakcje domów z tej samej grupy kondygnacji i o zbliżonej powierzchni.
// Zasady dobrano na 599 sprzedanych domach: każdy wyceniono z pozostałych i porównano z ceną z aktu (D129).
const NEAREST = 15, ENOUGH = 5, TOLERANCE = 0.3;

const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q, low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
};

export function similarHouseValue(rows, { area, floors = null, distanceOf = null }) {
  if (!(area > 0)) return null;
  const group = rows.filter(row => row.comparable_rate > 0 && row.rate_area > 0
    && (!(floors > 0) || row.building_floors > 0 && row.building_floors > 1 === floors > 1));
  const close = group.filter(row => Math.abs(row.rate_area / area - 1) <= TOLERANCE);
  let chosen = close.length >= ENOUGH ? close : group;
  if (distanceOf) {
    chosen = chosen.map(row => ({ row, distance: distanceOf(row) })).filter(({ distance }) => distance != null)
      .sort((a, b) => a.distance - b.distance).slice(0, NEAREST).map(({ row }) => row);
  }
  if (chosen.length < ENOUGH) return null;
  const rates = chosen.map(row => row.comparable_rate).sort((a, b) => a - b);
  return { rows: chosen, area, count: rates.length, rate: quantile(rates, 0.5), value: quantile(rates, 0.5) * area,
    low: quantile(rates, 0.25) * area, high: quantile(rates, 0.75) * area };
}
