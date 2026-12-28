import { encodeContext } from "../context.js";

// Dane analizowanej nieruchomości wpisane w RCN, osobno dla każdego rodzaju. Tylko dla bieżącej lokalizacji i do zamknięcia strony.
let savedFor = null, usedType = null;
const byType = new Map();
const listeners = new Set();
const notify = () => { for (const listener of listeners) listener(); };
const keyOf = location => location?.version === "2" ? encodeContext(location).encoded : null;

function open(location) {
  const key = keyOf(location);
  if (key && key !== savedFor) {
    byType.clear();
    usedType = null;
    savedFor = key;
  }
  return key;
}

export function saveTypedSubject(location, type, fields) {
  if (!type || !open(location)) return;
  byType.set(type, { ...byType.get(type), ...fields });
  notify();
}

export function typedSubject(location, type) {
  const key = keyOf(location);
  return key && key === savedFor ? { ...byType.get(type) } : {};
}

// Rodzaj nieruchomości ostatnio analizowany w RCN.
export function saveSubjectType(location, type) {
  if (!type || !open(location) || type === usedType) return;
  usedType = type;
  notify();
}

export function subjectType(location) {
  const key = keyOf(location);
  return key && key === savedFor ? usedType : null;
}

export function clearTypedSubject() {
  byType.clear();
  usedType = null;
  notify();
}

export function subscribeTypedSubject(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
