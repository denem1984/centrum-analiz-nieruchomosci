import { parcelParts } from "../../location/shared.js";
import { createSearchApi, resolveParcelAdministrativeNames } from "./search.js";

export function parseParcelList(text) {
  const valid = [], invalid = [];
  let duplicates = 0;
  const seen = new Set();
  for (const raw of text.split(/[\s,;]+/u).filter(Boolean)) {
    const id = raw.replace(/(\.\d{4}\.)ar_/i, "$1AR_");
    const parts = parcelParts(id);
    if (!parts) {
      invalid.push(raw);
      continue;
    }
    if (seen.has(id)) {
      duplicates += 1;
      continue;
    }
    seen.add(id);
    valid.push({ ...parts, id });
  }
  return { valid, invalid, duplicates };
}

export function mountParcelListImport(container, { addList, lookupSelection, select, fitSelection, isReady }) {
  const document = container.ownerDocument;
  const lifetime = new AbortController();
  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const root = element("details");
  root.className = "dzialki-parcel-import";
  root.append(element("summary", "Dodaj działki z listy"));
  const form = element("form");
  const label = element("label", "Identyfikatory działek");
  const input = element("textarea");
  input.id = "dzialki-parcel-list";
  input.rows = 5;
  input.spellcheck = false;
  input.setAttribute("autocomplete", "off");
  input.setAttribute("aria-describedby", "dzialki-parcel-list-help");
  label.htmlFor = input.id;
  const hint = element("p", "Wklej pełne identyfikatory, po jednym w wierszu. Możesz też użyć przecinka lub średnika.");
  hint.id = "dzialki-parcel-list-help";
  const submit = element("button", "Zaznacz i dodaj do PDF");
  submit.id = "dzialki-parcel-list-submit";
  submit.type = "submit";
  submit.className = "dashboard-action";
  const retry = element("button", "Ponów dla pominiętych");
  retry.id = "dzialki-parcel-list-retry";
  retry.type = "button";
  retry.hidden = true;
  const status = element("p");
  status.id = "dzialki-parcel-list-status";
  status.setAttribute("role", "status");
  const skipped = element("ul");
  skipped.id = "dzialki-parcel-list-skipped";
  skipped.hidden = true;
  form.append(label, input, hint, submit, retry, status, skipped);
  root.append(form);
  container.append(root);

  const api = createSearchApi({ timeoutMs: 20000, retries: 0 });
  let working = false, retryEntries = [];
  const refresh = () => {
    submit.disabled = retry.disabled = working || !isReady();
    input.disabled = working;
  };

  async function resolve(entry, signal) {
    const saved = lookupSelection(entry.id);
    if (saved?.geometry) return saved;
    const record = await api.parcel(entry.districtId, entry.number, { requireExactId: true, signal });
    if (record?.id !== entry.id || !record.geometry) return null;
    const names = resolveParcelAdministrativeNames(record);
    return {
      parcel: { id: entry.id, number: record.number || entry.number },
      region: { code: entry.districtId, name: names.regionName },
      ...names,
      geometry: record.geometry,
      extent: record.extent,
    };
  }

  async function run({ valid, invalid, duplicates }) {
    if (working || !isReady()) return;
    if (!valid.length && !invalid.length) {
      status.textContent = "Wklej co najmniej jeden pełny identyfikator działki.";
      input.focus();
      return;
    }
    working = true;
    refresh();
    retry.hidden = true;
    skipped.hidden = true;
    skipped.replaceChildren();
    try {
      const result = valid.length ? await addList(valid, {
        resolve, select, signal: lifetime.signal,
        onProgress: done => { status.textContent = "Sprawdzanie działek: " + done + "/" + valid.length + "."; },
      }) : [];
      if (lifetime.signal.aborted) return;
      if (!result) {
        status.textContent = "Poczekaj na zakończenie bieżącej operacji raportu i spróbuj ponownie.";
        retry.hidden = !retryEntries.length;
        return;
      }
      const accepted = result.filter(item => item.state === "added" || item.state === "existing");
      const added = accepted.filter(item => item.state === "added").length;
      const missing = result.filter(item => item.state === "missing");
      const errors = result.filter(item => item.state === "error");
      const summary = ["Na liście PDF: " + accepted.length + " (nowych: " + added + ")"];
      if (duplicates) summary.push("Powtórzenia na wejściu: " + duplicates);
      if (invalid.length) summary.push("Błędne identyfikatory: " + invalid.length);
      if (missing.length) summary.push("Brak wyniku: " + missing.length);
      if (errors.length) summary.push("Błędy odczytu: " + errors.length);
      status.textContent = summary.join(" · ") + ".";
      for (const value of invalid) skipped.append(element("li", value + " — nieprawidłowy identyfikator"));
      for (const item of missing) skipped.append(element("li", item.id + " — usługa nie zwróciła działki"));
      for (const item of errors) skipped.append(element("li", item.id + " — błąd pobierania danych"));
      skipped.hidden = !skipped.children.length;
      const retryIds = new Set([...missing, ...errors].map(item => item.id));
      retryEntries = valid.filter(entry => retryIds.has(entry.id));
      retry.hidden = retryEntries.length === 0;
      if (accepted.length) fitSelection(accepted.map(item => item.id));
    } catch {
      if (!lifetime.signal.aborted) status.textContent = "Nie udało się dokończyć importu. Możesz ponowić próbę.";
    } finally {
      working = false;
      if (!lifetime.signal.aborted) refresh();
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    void run(parseParcelList(input.value));
  });
  retry.addEventListener("click", () => void run({ valid: retryEntries, invalid: [], duplicates: 0 }));
  refresh();
  return { refresh, cleanup: () => lifetime.abort() };
}
