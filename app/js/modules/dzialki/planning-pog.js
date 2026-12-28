import { polishToday, ruAct } from "./pog-acts.js";
import { ruPogPoint } from "./pog-point.js";

export function pogStatusLayer(value) {
  const name = String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}|[\s_-]/gu, "");
  if (name.endsWith("/adoption") || ["wtrakcieprzyjmowania", "adoption"].includes(name)) return "pogPending";
  if (name.endsWith("/elaboration") || ["wopracowaniu", "elaboration"].includes(name)) return "pogDraftRu";
  if (name.endsWith("/legalforce") || ["prawniewiazacylubrealizowany", "prawniewiazacy", "legalforce"].includes(name)) return "pogAdopted";
  return null;
}

// Dopisuje uchwałę, datę wejścia w życie i nieważność. Rejestr podaje w opisie punktu tylko datę wersji danych.
export async function withAct(result, layerId, { signal, fetchImpl, retryDelay, today = polishToday() }) {
  if (!["pogAdopted", "pogPending"].includes(layerId) || !result.plan) return result;
  let failed = false;
  const found = result.plan.id ? await ruAct(result.plan.id, { signal, fetchImpl, retryDelay }).catch(() => { signal?.throwIfAborted(); failed = true; return null; }) : null;
  const plan = { ...result.plan, ...found };
  if (layerId === "pogPending" && plan.wejscieWZycie && plan.wejscieWZycie <= today) {
    plan.uwagaStatusu = "Według uchwały plan już wszedł w życie, a źródło nadal podaje status „w trakcie przyjmowania”.";
  }
  // Nieodczytane dokumenty mogą zawierać rozstrzygnięcie o nieważności.
  return { ...result, plan, ...(failed ? { incomplete: true } : {}), ...(plan.uniewaznienie ? {} : { niewaznoscNieznana: true }) };
}

// Najpierw Rejestr Urbanistyczny, a gdy nie ma w nim strefy, usługa gminy.
// „geometry” i „requests” pozwalają zapasowemu odczytowi z granic dzielić odpowiedzi z udziałami stref na działce.
export async function pogDetails(layerId, point, options) {
  const { signal, fetchImpl, municipal, retryDelay } = options;
  signal.throwIfAborted();
  const national = await ruPogPoint(layerId, point, options)
    .then(data => ({ ...data, ...(data.zones.length || data.plan ? { source: "Rejestr Urbanistyczny", service: "ru" } : {}) }))
    .catch(error => { signal.throwIfAborted(); return { error }; });
  signal.throwIfAborted();
  const read = result => withAct(result, layerId, { signal, fetchImpl, retryDelay });
  if (national.zones?.length) return read(national);
  let municipalFailed = false;
  const local = await Promise.resolve().then(municipal).catch(() => { signal.throwIfAborted(); municipalFailed = true; return null; });
  if (local) return read(local);
  if (national.error) throw national.error;
  return read({ ...(national.plan ? national : { zones: [], plan: null }), incomplete: municipalFailed || Boolean(national.incomplete) });
}
