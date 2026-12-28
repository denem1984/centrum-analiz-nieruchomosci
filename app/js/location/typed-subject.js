import { encodeContext } from "../context.js";

// Dane analizowanej nieruchomości wpisane w RCN, osobno dla każdego rodzaju. Tylko dla bieżącej lokalizacji i do zamknięcia strony.
let savedFor = null;
const byType = new Map();
const listeners = new Set();
const notify = () => { for (const listener of listeners) listener(); };
const keyOf = location => location?.version === "2" ? encodeContext(location).encoded : null;

export function saveTypedSubject(location, type, fields) {
  const key = keyOf(location);
  if (!key || !type) return;
  if (key !== savedFor) byType.clear();
  savedFor = key;
  byType.set(type, { ...byType.get(type), ...fields });
  notify();
}

export function typedSubject(location, type) {
  const key = keyOf(location);
  return key && key === savedFor ? { ...byType.get(type) } : {};
}

export function clearTypedSubject() {
  byType.clear();
  notify();
}

export function subscribeTypedSubject(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
