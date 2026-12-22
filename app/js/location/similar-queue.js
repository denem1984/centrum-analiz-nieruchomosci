// Lokalizacje przekazywane z innych zakładek do Rozkładu nieruchomości podobnych.
// Czekają, dopóki zakładka nie zostanie otwarta. Zmiana lokalizacji w Starcie je usuwa.
export function createSimilarQueue() {
  const known = new Set(), listeners = new Set();
  let waiting = [];
  return Object.freeze({
    add(items) {
      const fresh = items.filter(({ key }) => !known.has(key) && known.add(key));
      waiting.push(...fresh);
      if (fresh.length) for (const listener of listeners) listener();
      return fresh.length;
    },
    take() {
      const items = waiting;
      waiting = [];
      return items;
    },
    release: key => known.delete(key),
    clear() {
      known.clear();
      waiting = [];
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
}

export const similarQueue = createSimilarQueue();
