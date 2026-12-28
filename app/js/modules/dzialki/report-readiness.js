const MAX_LAYER_WAIT_MS = 62_000;
const TILE_FADE_SETTLE_MS = 250;

export function reportTileState(label, { loaded, total }, loading) {
  const state = total > 0 && loaded === total ? "ready" : loading ? "loading" : "incomplete";
  return { label, state, failed: state === "incomplete", detail: loaded + "/" + total + " kafelków wczytanych" };
}

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function waitForReportLayers(read, { signal, onWait, timeoutMs = MAX_LAYER_WAIT_MS, intervalMs = 200,
  settleMs = TILE_FADE_SETTLE_MS }) {
  const deadline = performance.now() + timeoutMs;
  let settledAt;
  for (;;) {
    signal.throwIfAborted();
    const layers = read();
    if (!layers) return null;
    const pending = layers.filter(layer => layer.state === "loading");
    const now = performance.now();
    const remaining = deadline - now;
    settledAt = pending.length ? undefined : (settledAt ?? now);
    if ((!pending.length && now - settledAt >= settleMs) || remaining <= 0) {
      return layers.filter(layer => ["loading", "incomplete", "error"].includes(layer.state)).map(layer =>
        layer.label + " – " + (layer.state === "loading" ? "upłynął czas oczekiwania. " : "") + layer.detail);
    }
    if (pending.length) onWait?.(pending.map(layer => layer.label));
    const settleRemaining = settledAt === undefined ? intervalMs : settledAt + settleMs - now;
    await pause(Math.min(intervalMs, remaining, settleRemaining), signal);
  }
}
