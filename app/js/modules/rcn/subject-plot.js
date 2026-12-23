import { parcelParts } from "../../location/shared.js";
import { createSearchApi } from "../dzialki/search.js";
import { zoneLabel } from "./plan-zone.js";
import { plotSize } from "./plot-size.js";

// Działka wybrana w Start jako taki sam wiersz co transakcja, więc wymiary i strefę liczy ten sam kod. Null, gdy ULDK jej nie zna.
export async function subjectPlot(id, { signal, fetchImpl = globalThis.fetch } = {}) {
  const parts = parcelParts(id);
  if (!parts) return null;
  const parcel = await createSearchApi({ fetchImpl, timeoutMs: 15_000, retries: 0 })
    .parcel(parts.districtId, parts.number, { signal, requireExactId: true });
  if (!parcel) return null;
  const row = { local_id: id, parcel_count: 1, geometry: parcel.geometry };
  return { ...row, plot: plotSize(row) };
}

export function subjectPlotText(row) {
  const facts = [row?.plot?.text, row?.plan_zone && "strefa: " + zoneLabel(row.plan_zone)].filter(Boolean);
  return facts.length ? "Analizowana działka: " + facts.join(" · ") : "";
}
