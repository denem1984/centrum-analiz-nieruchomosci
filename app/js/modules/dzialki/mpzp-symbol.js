// Oznaczenie terenu odczytane przez użytkownika z rysunku planu. Trwa do zamknięcia strony, tak jak lista raportu.
export const MPZP_FIELD = "Zagospodarowanie (MPZP)";
export const MPZP_SYMBOL_LABEL = "Oznaczenie z rysunku planu";
export const NO_ZONE_NOTICE = "Źródła podały plan miejscowy, ale nie przeznaczenie terenu. Sprawdź rysunek planu na mapie.";

const symbols = new Map();
const drawings = new Map();
const listeners = new Set();
const clean = value => String(value ?? "").trim().replace(/\s+/g, " ");

export const planSymbol = id => symbols.get(id) ?? { symbol: "", opis: "" };
export function planSymbolText(id) {
  const { symbol, opis } = planSymbol(id);
  return [clean(symbol), clean(opis)].filter(Boolean).join(" – ");
}
export function setPlanSymbol(id, { symbol = "", opis = "" }) {
  if (!id) return;
  if (clean(symbol) || clean(opis)) symbols.set(id, { symbol, opis });
  else symbols.delete(id);
  for (const listener of listeners) listener(id);
}
// Rysunek planu w skali wybranej w popupie. Trafia do raportu w całości, pod danymi działki.
export const planDrawing = id => drawings.get(id) ?? null;
export function setPlanDrawing(id, drawing) {
  if (!id || !drawing && !drawings.has(id)) return;
  if (drawing) drawings.set(id, { id, ...drawing });
  else drawings.delete(id);
  for (const listener of listeners) listener(id);
}
export function subscribePlanSymbols(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Wpis i rysunek dochodzą przy każdym użyciu danych działki, więc działają także po dodaniu działki do raportu.
export function withPlanSymbol(parcel) {
  const text = planSymbolText(parcel.id), drawing = planDrawing(parcel.id);
  if (!text) return drawing ? { ...parcel, planDrawing: drawing } : parcel;
  return { ...parcel, ...(drawing && { planDrawing: drawing }),
    notices: parcel.notices?.filter(notice => notice !== NO_ZONE_NOTICE),
    fields: parcel.fields?.map(([label, value]) => [label,
      label === MPZP_FIELD ? [value, MPZP_SYMBOL_LABEL + ": " + text].filter(Boolean).join("\n") : value]) };
}