// Pamięć działek pobranych dla kolejnych widoków mapy. Obszar to { south, west, north, east }.
const MAX_REMEMBERED = 30000;
const MAX_IN_VIEW = 8000;

const boxes = new WeakMap();
function featureBox(feature) {
  const known = boxes.get(feature.geometry);
  if (known) return known;
  const box = { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity };
  const visit = (value) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] !== "number") { value.forEach(visit); return; }
    box.west = Math.min(box.west, value[0]); box.east = Math.max(box.east, value[0]);
    box.south = Math.min(box.south, value[1]); box.north = Math.max(box.north, value[1]);
  };
  visit(feature.geometry.coordinates);
  boxes.set(feature.geometry, box);
  return box;
}

const contains = (outer, inner) => outer.south <= inner.south && outer.west <= inner.west
  && outer.north >= inner.north && outer.east >= inner.east;
const touches = (a, b) => a.south <= b.north && a.north >= b.south && a.west <= b.east && a.east >= b.west;
const size = (box) => Math.max(0, box.north - box.south) * Math.max(0, box.east - box.west);
const common = (a, b) => ({ south: Math.max(a.south, b.south), west: Math.max(a.west, b.west),
  north: Math.min(a.north, b.north), east: Math.min(a.east, b.east) });

// Części obszaru, których nie ma w znanym prostokącie.
export function missingParts(box, known) {
  const shared = common(box, known);
  if (!(shared.south < shared.north && shared.west < shared.east)) return [box];
  return [
    { ...box, north: shared.south }, { ...box, south: shared.north },
    { ...box, south: shared.south, north: shared.north, east: shared.west },
    { ...box, south: shared.south, north: shared.north, west: shared.east },
  ].filter((part) => part.south < part.north && part.west < part.east);
}

export function createParcelAreas({ maxRemembered = MAX_REMEMBERED, maxInView = MAX_IN_VIEW } = {}) {
  let areas = [];
  const inside = (area, box) => area.features.filter((feature) => touches(featureBox(feature), box));

  function remember(box, features) {
    // Pusty wynik może być chwilowym brakiem danych w źródle, więc następnym razem pytamy ponownie.
    if (!features.length) return;
    // Obszar zawarty w nowym jest już niepotrzebny.
    areas = [{ box, features }, ...areas.filter((area) => !contains(box, area.box))];
    let total = 0;
    areas = areas.filter((area, index) => (total += area.features.length) <= maxRemembered || index === 0);
  }

  return {
    clear() { areas = []; },
    // Działki dla widoku, który w całości jest w pamięci, albo null.
    find(view, box = view) {
      const area = areas.find((item) => contains(item.box, view));
      if (!area) return null;
      areas = [area, ...areas.filter((item) => item !== area)];
      return inside(area, box);
    },
    // request(box) zwraca { features, truncated }. Po przesunięciu mapy pobierany jest tylko brakujący pas.
    async load(box, request) {
      const shared = (area) => size(common(area.box, box));
      const base = areas.reduce((best, area) => (!best || shared(area) > shared(best) ? area : best), null);
      if (base && shared(base) >= size(box) / 2) {
        const parts = await Promise.all(missingParts(box, base.box).map(request));
        const byId = new Map();
        for (const feature of [...inside(base, box), ...parts.flatMap((part) => part.features)]) {
          byId.set(feature.properties?.id_dzialki ?? feature, feature);
        }
        if (!parts.some((part) => part.truncated) && byId.size <= maxInView) {
          const features = [...byId.values()];
          remember(box, features);
          return { features, truncated: false };
        }
      }
      const result = await request(box);
      if (!result.truncated) remember(box, result.features);
      return result;
    },
  };
}
