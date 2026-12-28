// Plan ogólny w punkcie z Rejestru Urbanistycznego. Rejestr ma dwie usługi: szybki opis punktu oraz granice stref.
// Gdy opis punktu milczy albo zwraca błąd, plan jest odczytywany z granic.
import { loadRuPlanInfo } from "./planning-services.js";
import { planKey } from "./pog-acts.js";
import { buildPogAreaUrl, parcelFrame, readAreas, ringsContain } from "./pog-parcel.js";
import { loadPlanningProjection } from "./planning-projection.js";

const PATIENCE_MS = 4000;
// Po zapasowym odczycie opis punktu nie jest przez ten czas pytany, żeby nie obciążać przeciążonego serwera.
const SILENT_MS = 300000;
const silent = new WeakMap();

async function pointFromAreas(layerId, latlng, { geometry, loadProjection = loadPlanningProjection, requests = new Map(), ...options }) {
  const project = await loadProjection(), point = project([latlng.lng, latlng.lat]), [east, north] = point;
  options.signal?.throwIfAborted();
  const near = [east - 1, north - 1, east + 1, north + 1];
  // Zasięg całej działki pozwala użyć tej samej odpowiedzi do policzenia udziałów stref.
  const whole = geometry ? (await parcelFrame(geometry, loadProjection)).box : null;
  const inside = whole && whole[0] <= east && east <= whole[2] && whole[1] <= north && north <= whole[3];
  const read = async (type, box = inside ? whole : near) => (await readAreas(buildPogAreaUrl("ru", type, box), { ...options, requests }))
    .filter(item => !item.ended && item.layerId === layerId && ringsContain(item.rings, point));
  const optional = type => read(type).catch(() => { options.signal?.throwIfAborted(); return null; });
  const [found, areas, acts] = await Promise.all([
    read("StrefaPlanistyczna").catch(error => { if (inside && error.tooMany) return read("StrefaPlanistyczna", near); throw error; }),
    optional("ObszarUzupelnieniaZabudowy"), optional("AktPlanowaniaPrzestrzennego")]);
  const act = acts?.filter(item => item.act).sort((a, b) => (b.act.wersjaOd ?? "").localeCompare(a.act.wersjaOd ?? ""))[0];
  const key = act && planKey(act.id), ofPlan = item => !key || !item.plan || (item.plan + "/").includes("/" + key + "/");
  const plan = act ? { ...act.act, id: act.id } : null;
  return {
    plans: plan ? [plan] : [], plan,
    zones: found.filter(item => item.oznaczenie && ofPlan(item)).map(({ rings: _rings, layerId: _layer, plan: _plan, id: _id, ended: _ended, ...zone }) => zone),
    infill: areas?.filter(item => item.oznaczenie && ofPlan(item)).map(item => item.oznaczenie),
    ...(areas && acts ? {} : { incomplete: true }),
  };
}

export async function ruPogPoint(layerId, latlng, options) {
  const { signal, fetchImpl = globalThis.fetch, retryDelay, patience = PATIENCE_MS } = options;
  const { municipal: _municipal, patience: _patience, ...areaOptions } = options;
  const readSpare = () => pointFromAreas(layerId, latlng, { ...areaOptions, fetchImpl });
  if (Date.now() < (silent.get(fetchImpl) ?? 0)) {
    try { return await readSpare(); } catch (error) { signal?.throwIfAborted(); silent.delete(fetchImpl); throw error; }
  }
  const unneeded = new AbortController();
  let timer, started = false, finished = false;
  const direct = loadRuPlanInfo("pog", latlng, { signal: signal ? AbortSignal.any([signal, unneeded.signal]) : unneeded.signal, fetchImpl, layerId, retryDelay });
  const spare = new Promise((resolve, reject) => {
    const start = () => {
      if (started) return;
      started = true;
      clearTimeout(timer);
      if (signal?.aborted) reject(signal.reason); else readSpare().then(resolve, reject);
    };
    timer = setTimeout(start, patience);
    direct.then(() => clearTimeout(timer), start);
  }).then(data => {
    if (!finished) { silent.set(fetchImpl, Date.now() + SILENT_MS); unneeded.abort(); }
    return data;
  });
  try {
    return await Promise.any([direct, spare]);
  } catch (error) {
    signal?.throwIfAborted();
    throw error.errors?.[0] ?? error;
  } finally { finished = true; }
}
