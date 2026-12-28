const FAILED_STATES = ["error", "incomplete"];

// Mówi tylko o warstwach, które da się jeszcze wczytać. Podpowiedź „przybliż mapę” i nieustalone grupy własności zostają w panelu.
export function layerProgress(layers) {
  const names = test => [...new Set(layers.filter(test).map(layer => layer.label))];
  return {
    loading: names(layer => layer.state === "loading"),
    failed: names(layer => layer.failed && FAILED_STATES.includes(layer.state)),
    done: names(layer => ["ready", "complete", "empty"].includes(layer.state)),
  };
}

// Znak na dole mapy. Leży obok mapy, a nie w niej, więc nie trafia na zapisany widok.
export function mountLoadingIndicator(viewport, { read, retry, intervalMs = 300, delayMs = 500, now = () => performance.now() }) {
  const document = viewport.ownerDocument;
  const root = document.createElement("div");
  root.className = "dzialki-loading";
  root.hidden = true;
  const text = document.createElement("span");
  text.setAttribute("role", "status");
  text.setAttribute("aria-live", "polite");
  const button = (label, action) => {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.addEventListener("click", action);
    return node;
  };
  let shown = "", since = 0, failed = [];
  const dismissed = new Set();
  const again = button("Spróbuj ponownie", () => { retry(); update(); });
  const close = button("×", () => { for (const name of failed) dismissed.add(name); update(); });
  close.setAttribute("aria-label", "Ukryj komunikat");
  root.append(text, again, close);
  viewport.append(root);

  function update() {
    const progress = layerProgress(read() ?? []);
    for (const name of progress.done) dismissed.delete(name);
    failed = progress.failed.filter(name => !dismissed.has(name));
    const kind = progress.loading.length ? "loading" : failed.length ? "failed" : "";
    // Krótkie przerwy między kafelkami nie powinny migać na mapie.
    if (kind !== shown) { shown = kind; since = now(); }
    if (kind && now() - since < delayMs) return;
    root.hidden = !kind;
    if (!kind) return;
    root.dataset.state = kind;
    again.hidden = close.hidden = kind === "loading";
    const message = kind === "loading" ? "Wczytywanie: " + progress.loading.join(", ") : "Nie wczytano w całości: " + failed.join(", ");
    if (text.textContent !== message) text.textContent = message;
  }
  const timer = setInterval(update, intervalMs);
  timer.unref?.();
  return { update, cleanup() { clearInterval(timer); root.remove(); } };
}
