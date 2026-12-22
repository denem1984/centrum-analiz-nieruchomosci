import { interiorPoint, REGISTRATION_GROUP_DESCRIPTIONS } from "./egib.js";

// geometry w EPSG:4326, tak jak na mapie.
// KIEG nie podaje grupy dla Białegostoku. GIS miasta uzupełnia ją dla jednej, dokładnie dopasowanej działki.
export async function withBialystokGroup(egib, id, geometry, { signal, fetchImpl } = {}) {
  if (!egib || egib.groupDescription || !/^206101_1\./.test(id ?? "")) return egib;
  const point = geometry && interiorPoint(geometry);
  if (!point) return egib;
  const [lng, lat] = point, step = 0.00002;
  const bounds = { getWest: () => lng - step, getEast: () => lng + step, getSouth: () => lat - step, getNorth: () => lat + step };
  try {
    // Import przy użyciu: thematic-services.js pośrednio importuje moduły, które korzystają z tego pliku.
    const { fillBialystokOwnership } = await import("./thematic-services.js");
    const { features: [parcel] } = await fillBialystokOwnership([{ geometry, properties: { id_dzialki: id } }], bounds, { signal, fetchImpl });
    const group = String(parcel.properties.GRUPA_REJESTROWA ?? "");
    const groupDescription = REGISTRATION_GROUP_DESCRIPTIONS[group];
    return groupDescription ? { ...egib, group, groupDescription } : egib;
  } catch {
    signal?.throwIfAborted();
    return egib;
  }
}
