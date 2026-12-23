// Przybliżona szerokość i długość działek: boki najmniejszego prostokąta opisanego na obrysie z rejestru cen.

// Działka wypełniająca mniejszą część prostokąta ma kształt, którego dwa boki nie opisują.
const REGULAR = 0.7;
const LISTED = 3;

const metres = value => value.toLocaleString("pl-PL", { maximumFractionDigits: value < 10 ? 1 : 0 });
// Twarde spacje, żeby zawijanie w tabeli nie rozrywało wymiaru.
const sizeText = ({ width, length }) => metres(width) + "\u00a0×\u00a0" + metres(length) + "\u00a0m";
const ringArea = points => Math.abs(points.reduce((sum, [x, y], i) => {
  const [nextX, nextY] = points[(i + 1) % points.length];
  return sum + x * nextY - nextX * y;
}, 0)) / 2;

// Obrys każdej działki z aktu albo pusta lista, gdy rejestr nie podaje wszystkich.
export function parcelPolygons({ geometry, parcel_count: count }) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.length < (Number(count) || 1) ? [] : polygons;
}

// Układ w metrach wokół pierwszego punktu. Na odległościach w obrębie jednej transakcji zniekształcenie jest pomijalne.
function toMetres(polygons) {
  const [lng0, lat0] = polygons[0][0][0], phi = lat0 * Math.PI / 180;
  const x = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi), y = 111132.954 - 559.822 * Math.cos(2 * phi);
  return polygons.map(rings => rings.map(ring => ring.map(([lng, lat]) => [(lng - lng0) * x, (lat - lat0) * y])));
}

function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = list => {
    const chain = [];
    for (const p of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

// Najmniejszy prostokąt zawsze ma bok na jednej z krawędzi otoczki.
function rectangle(polygons) {
  const area = polygons.reduce((sum, [outer, ...holes]) => sum + ringArea(outer) - holes.reduce((all, hole) => all + ringArea(hole), 0), 0);
  const corners = hull(polygons.flatMap(([outer]) => outer));
  let best = null;
  corners.forEach(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % corners.length], side = Math.hypot(nextX - x, nextY - y);
    if (!side) return;
    const cos = (nextX - x) / side, sin = (nextY - y) / side;
    const along = corners.map(([px, py]) => px * cos + py * sin), across = corners.map(([px, py]) => py * cos - px * sin);
    const a = Math.max(...along) - Math.min(...along), b = Math.max(...across) - Math.min(...across);
    if (!best || a * b < best.width * best.length) best = { width: Math.min(a, b), length: Math.max(a, b) };
  });
  return best?.width > 0 && area > 0 ? { ...best, area, regular: area / (best.width * best.length) >= REGULAR } : null;
}

// `width` i `length` podajemy tylko wtedy, gdy dwa boki rzeczywiście opisują cały sprzedany teren.
export function plotSize(row) {
  const polygons = parcelPolygons(row);
  if (!polygons.length) return null;
  const parcels = toMetres(polygons), whole = rectangle(parcels);
  if (!whole) return null;
  const sides = whole.regular ? { width: whole.width, length: whole.length } : { width: null, length: null };
  if (parcels.length === 1) return { ...sides, text: sizeText(whole) + (whole.regular ? "" : " (nieregularna)") };
  if (whole.regular) return { ...sides, text: "razem " + sizeText(whole) };
  const sizes = parcels.map(parcel => rectangle([parcel])).filter(Boolean).sort((a, b) => b.area - a.area);
  const rest = parcels.length - Math.min(sizes.length, LISTED);
  return { ...sides, text: sizes.slice(0, LISTED).map(size => sizeText(size) + (size.regular ? "" : " (nieregularna)")).join(", ")
    + (rest ? " i jeszcze " + rest : "") };
}
