import { encodeContext } from "../../context.js";
import { propertyVerification } from "../../location/property-verification.js";
import { getDzialkiState } from "./state.js";
import { collectReportParcel, parcelUnitReport, reportMapLayers, reportMapLegends } from "./report-data.js";
import { NO_ZONE_NOTICE, planDrawing, subscribePlanSymbols, withPlanSymbol } from "./mpzp-symbol.js";
import { captureReportMap } from "./report-snapshot.js";
import { downloadParcelPdf } from "./report-pdf.js";
import { waitForReportLayers } from "./report-readiness.js";

// Draft belongs to the current application session, including tab changes (D15).
const parcels = [];
const snapshots = [];
let unitChoice = { key: null, checked: false };
let draftLocation;
// Pobieranie danych lub zapis mapy, które trwa także po zmianie zakładki.
let currentTask = null;
let stopTask = () => {};
let mapProblem = "";

// Działki z brakami są czytane ponownie przed utworzeniem PDF. Trwała odmowa źródła nie może spowalniać każdego raportu.
const MAX_FILLS = 3, FILL_TIME_MS = 60_000, READ_AT_ONCE = 3;
const sources = new Map(); // Dane wejściowe odczytu działki, razem z tym, co już o niej wiadomo.
const fills = new Map();
// Ostatnio otwarta lista raportu. Raport zbiorczy uzupełnia ją także po wyjściu z Analizy działki.
let draftView = null;

const incompleteParcels = () => parcels.filter(({ id, missing }) => missing?.length && sources.has(id) && (fills.get(id) ?? 0) < MAX_FILLS);
const losesData = (entry, previous) => entry.missing?.some(part => !previous.missing?.includes(part));

async function fillParcels(readEntry, signal) {
  const waiting = incompleteParcels(), started = Date.now();
  while (waiting.length && Date.now() - started < FILL_TIME_MS) {
    await Promise.all(waiting.splice(0, READ_AT_ONCE).map(async ({ id }) => {
      fills.set(id, (fills.get(id) ?? 0) + 1);
      try {
        const entry = await readEntry(sources.get(id), signal);
        const index = parcels.findIndex(parcel => parcel.id === id);
        if (index >= 0 && entry?.id === id && !losesData(entry, parcels[index])) parcels[index] = entry;
      } catch { signal.throwIfAborted(); }
    }));
  }
}

// Zwraca null, gdy nie ma czego uzupełniać.
export function completeReportParcels() {
  if (currentTask || !draftView || !incompleteParcels().length) return null;
  const controller = new AbortController();
  const task = fillParcels(draftView.readEntry, controller.signal).then(() => draftView?.update(), () => {})
    .finally(() => { if (currentTask === task) currentTask = null; });
  currentTask = task;
  stopTask = () => controller.abort();
  return task;
}

export const parcelReportSize = () => ({ parcels: parcels.length, snapshots: snapshots.length });

// Raport zbiorczy czeka na koniec trwającego zapisu.
export const parcelReportBusy = () => currentTask !== null;
// Powód, dla którego ostatni widok mapy nie trafił do raportu.
export const parcelMapProblem = () => mapProblem;

export function setParcelReportLocation(key) {
  if (draftLocation === key) return;
  draftLocation = key;
  stopTask();
  mapProblem = "";
  parcels.length = snapshots.length = 0;
  sources.clear();
  fills.clear();
  draftView = null;
  unitChoice = { key: null, checked: false };
}

export function mountParcelPdf(container, { mapViewport, getMapNode, getViewKey, getLayerStates, planningHelp,
  readParcel = collectReportParcel, capture = captureReportMap, download = downloadParcelPdf,
  verification = propertyVerification, onDraft = () => {} }) {
  const { ownerDocument: document } = container;
  const lifetime = new AbortController();
  let busy = false;
  let noticeTimer;
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
  };
  const root = node("section");
  root.className = "dzialki-pdf";
  root.setAttribute("aria-labelledby", "dzialki-pdf-heading");
  const heading = node("h3", "Raport PDF");
  heading.id = "dzialki-pdf-heading";
  root.append(heading);
  function button(parent, id, label, action) {
    const element = node("button", label);
    element.id = id;
    element.type = "button";
    element.addEventListener("click", action);
    parent.append(element);
    return element;
  }
  const add = button(root, "dzialki-pdf-add-parcel", "Dodaj działkę do raportu", () => {
    const selection = getDzialkiState().selectedParcel;
    if (selection) addParcel({ selection });
  });
  const addMap = button(root, "dzialki-pdf-add-map", "Dodaj widok mapy", () => addSnapshot());
  const parcelList = node("ul"), snapshotList = node("ul");
  parcelList.id = "dzialki-pdf-parcels";
  snapshotList.id = "dzialki-pdf-snapshots";
  root.append(node("h4", "Działki"), parcelList, node("h4", "Widoki mapy"), snapshotList);
  const unitBlock = node("div");
  unitBlock.className = "dzialki-pdf-unit";
  const unitLabel = node("label");
  const includeUnit = node("input");
  includeUnit.type = "checkbox";
  includeUnit.id = "dzialki-pdf-include-unit";
  includeUnit.setAttribute("aria-describedby", "dzialki-pdf-unit-address dzialki-pdf-unit-hint");
  includeUnit.addEventListener("change", () => { unitChoice.checked = includeUnit.checked; publishDraft(); });
  unitLabel.append(includeUnit, node("span", "Dołącz dane lokalu ze Startu"));
  const unitAddress = node("p"), unitHint = node("p");
  unitAddress.id = "dzialki-pdf-unit-address";
  unitHint.id = "dzialki-pdf-unit-hint";
  unitBlock.append(unitLabel, unitAddress, unitHint);
  root.append(unitBlock);
  const exportNotice = node("p");
  exportNotice.id = "dzialki-pdf-limits";
  exportNotice.className = "dzialki-help";
  root.append(exportNotice);
  const save = button(root, "dzialki-pdf-save", "Pobierz PDF", () => run("Tworzenie PDF…", async publish => {
    if (incompleteParcels().length) {
      publish("Uzupełnianie brakujących danych działek…", "progress");
      await fillParcels(readEntry, lifetime.signal);
      render();
      publish("Tworzenie PDF…", "progress");
    }
    await download(parcels.map(withPlanSymbol), reportViews(), lifetime.signal, currentUnit());
    return { message: "PDF gotowy do pobrania." };
  }, "Nie udało się utworzyć PDF. Spróbuj ponownie."));
  save.setAttribute("aria-describedby", exportNotice.id);
  const clear = button(root, "dzialki-pdf-clear", "Wyczyść listę", () => {
    parcels.length = snapshots.length = 0;
    mapProblem = "";
    hideMapNotice();
    status.textContent = "Wyczyszczono listę raportu.";
    render();
    publishDraft();
  });
  const status = node("p");
  status.id = "dzialki-pdf-status";
  status.setAttribute("role", "status");
  root.append(status);
  container.append(root);

  // Keep the notice outside the Leaflet node used for PDF capture.
  const notice = node("div");
  notice.className = "dzialki-report-notice";
  notice.hidden = true;
  const noticeText = node("span");
  noticeText.setAttribute("aria-hidden", "true"); // Announced by the report's status region.
  notice.append(noticeText);
  const dismiss = button(notice, "dzialki-report-dismiss", "Zamknij", () => {
    hideMapNotice();
    getMapNode()?.focus({ preventScroll: true });
  });
  mapViewport?.append(notice);

  function hideMapNotice() {
    clearTimeout(noticeTimer);
    notice.hidden = true;
  }

  function renderList(list, items, kind, labelFor) {
    list.replaceChildren();
    if (!items.length) list.append(node("li", "Brak pozycji."));
    for (const [index, item] of items.entries()) {
      const label = labelFor(item, index);
      const li = node("li", label);
      const remove = button(li, "dzialki-pdf-remove-" + kind + "-" + index, "Usuń", () => {
        items.splice(index, 1);
        hideMapNotice();
        status.textContent = "Usunięto pozycję z raportu.";
        render();
        publishDraft();
        (document.getElementById(remove.id) ?? (clear.disabled ? addMap : clear)).focus();
      });
      remove.disabled = busy;
      remove.setAttribute("aria-label", "Usuń " + label);
      const { notices } = kind === "parcel" ? withPlanSymbol(item) : item;
      if (notices?.length) {
        const details = node("details");
        const summary = node("summary", "Ograniczenia zapisu");
        const reasons = node("ul");
        reasons.append(...notices.map(reason => node("li", reason)));
        details.append(summary, reasons);
        li.append(details);
      }
      list.append(li);
    }
  }
  function renderUnit() {
    const { location, state } = verification.get();
    const unit = parcelUnitReport(location, state);
    unitBlock.hidden = !unit;
    if (!unit) {
      unitChoice = { key: null, checked: false };
      return;
    }
    const addressContext = encodeContext(location).encoded;
    const match = parcels.length === 1 && parcels[0].addressContext === addressContext;
    const key = JSON.stringify([addressContext, state.unitNumber, parcels.map(parcel => parcel.id), match]);
    if (unitChoice.key !== key) unitChoice = { key, checked: match };
    includeUnit.checked = unitChoice.checked;
    includeUnit.disabled = busy || save.disabled;
    unitAddress.textContent = unit.address;
    unitHint.textContent = [
      match ? "Punkt adresowy leży na działce dodanej do raportu."
        : "Zaznacz, jeśli raport dotyczy działki lub widoku mapy dla tego adresu.",
      ...unit.notices,
    ].join(" ");
  }
  function currentUnit() {
    const { location, state } = verification.get();
    return !unitBlock.hidden && includeUnit.checked ? parcelUnitReport(location, state) : null;
  }
  const hasDraft = () => parcels.length > 0 || snapshots.length > 0;
  // Popup działki z listy powtarzałby jej dane i zasłaniał ją na mapie, także gdy trafiła na listę później.
  const reportViews = () => snapshots.map(({ plainImage, ...map }) =>
    plainImage && parcels.some(parcel => parcel.id === map.popupParcelId) ? { ...map, image: plainImage } : map);
  function publishDraft() {
    onDraft(hasDraft() ? { parcels: parcels.map(withPlanSymbol), snapshots: reportViews(), unitReport: currentUnit() } : null);
  }
  function render() {
    add.disabled = busy || !getDzialkiState().selectedParcel;
    addMap.disabled = busy || !getMapNode();
    save.disabled = clear.disabled = busy || (!parcels.length && !snapshots.length);
    renderList(parcelList, parcels, "parcel", parcel => parcel.id);
    renderList(snapshotList, snapshots, "map", (map, i) => "Widok " + (i + 1) + " · " + map.layers[0]);
    const hasLimits = [...parcels.map(withPlanSymbol), ...snapshots].some(item => item.notices?.length);
    exportNotice.hidden = !hasLimits;
    exportNotice.textContent = hasLimits ? "Sprawdź ograniczenia zapisu przy działkach lub widokach powyżej." : "";
    renderUnit();
  }
  async function run(...task) {
    if (busy || lifetime.signal.aborted) return;
    const running = perform(...task);
    currentTask = running;
    stopTask = () => lifetime.abort();
    try {
      return await running;
    } finally {
      if (currentTask === running) currentTask = null;
    }
  }
  async function perform(progress, operation, failure, onMap = false) {
    function publish(message, state) {
      if (lifetime.signal.aborted) return;
      status.textContent = message;
      if (!onMap || !mapViewport) return;
      notice.dataset.state = state;
      noticeText.textContent = message;
      dismiss.hidden = state === "progress" || state === "success";
      notice.hidden = false;
      if (state === "success") noticeTimer = setTimeout(hideMapNotice, 4000);
    }
    busy = true;
    hideMapNotice();
    publish(progress, "progress");
    render();
    try {
      const result = await operation(publish);
      publish(result.message, result.state ?? "success");
      return result;
    } catch {
      publish(failure, "error");
      return { message: failure, state: "error" };
    } finally {
      busy = false;
      if (!lifetime.signal.aborted) { render(); publishDraft(); }
    }
  }
  async function readEntry({ onEgib, ...input }, signal) {
    const { location } = verification.get();
    const point = location?.kind === "adres" ? location.point : null;
    const addressPoint = point?.role === "address" ? { lat: point.lat, lng: point.lon } : undefined;
    let egib;
    const parcel = await readParcel({ ...input, addressPoint, signal, onEgib(value) { egib = value; onEgib?.(value); } });
    signal.throwIfAborted();
    if (parcel) sources.set(parcel.id, { ...input, selection: { ...(input.selection ?? { parcel: { id: parcel.id } }), ...(egib && { egib }) } });
    return parcel && { ...parcel, addressContext: parcel.matchesAddress ? encodeContext(location).encoded : null };
  }

  // Ponowny odczyt w czasie awarii źródła nie zastępuje danych, które już są w raporcie.
  function storeEntry(entry) {
    fills.delete(entry.id);
    const existing = parcels.findIndex(item => item.id === entry.id);
    if (existing < 0) parcels.push(entry);
    else if (losesData(entry, parcels[existing])) return false;
    else parcels[existing] = entry;
    return true;
  }

  function addParcel(input) {
    return run("Pobieranie danych działki do raportu…", async () => {
      const parcel = await readEntry(input, lifetime.signal);
      if (!parcel) return { message: "Nie znaleziono działki w tym miejscu.", state: "warning" };
      if (!storeEntry(parcel)) {
        return { message: "Część źródeł nie odpowiedziała. W raporcie zostały poprzednie dane działki " + parcel.id + ".", state: "warning" };
      }
      // Przypomnienie o przeznaczeniu terenu zostaje przy działce na liście i nie zatrzymuje okienka na mapie.
      const notices = withPlanSymbol(parcel).notices?.filter(notice => notice !== NO_ZONE_NOTICE);
      return {
        message: "Działka " + parcel.id + " jest na liście raportu." + (notices?.length ? " " + notices[0] : ""),
        state: notices?.length ? "warning" : "success",
      };
    }, "Nie udało się pobrać działki do raportu. Spróbuj ponownie.", true);
  }

  async function addParcelList(entries, { resolve, select, onProgress, signal }) {
    const result = await run("Pobieranie działek z listy…", async () => {
      const batchSignal = AbortSignal.any([lifetime.signal, signal]);
      const results = [];
      const listed = new Set(parcels.map(parcel => parcel.id));
      const existing = new Set(parcels.filter(parcel => !parcel.missing?.length).map(parcel => parcel.id));
      onProgress(0);
      // Bound the number of simultaneous parcel and enrichment requests.
      const batchSize = 3;
      for (let start = 0; start < entries.length; start += batchSize) {
        batchSignal.throwIfAborted();
        const batch = await Promise.all(entries.slice(start, start + batchSize).map(async entry => {
          try {
            let selection = await resolve(entry, batchSignal);
            if (!selection) return { id: entry.id, state: "missing" };
            if (existing.has(entry.id)) return { id: entry.id, state: "existing", selection };
            const parcel = await readEntry({
              selection,
              onEgib: egib => { selection = { ...selection, egib, egibState: egib ? "ready" : "error" }; },
            }, batchSignal);
            if (parcel?.id === entry.id) return { id: entry.id, state: listed.has(entry.id) ? "existing" : "added", selection, parcel };
          } catch {
            batchSignal.throwIfAborted();
          }
          return { id: entry.id, state: "error" };
        }));
        batchSignal.throwIfAborted();
        for (const { id, state, selection, parcel } of batch) {
          if (selection && !select(selection)) {
            results.push({ id, state: "error" });
            continue;
          }
          if (parcel) storeEntry(parcel);
          results.push({ id, state });
        }
        onProgress(results.length);
      }
      const accepted = results.filter(({ state }) => state === "added" || state === "existing").length;
      return { results, message: "Działki z listy ujęte w raporcie: " + accepted + "." };
    }, "Nie udało się dokończyć importu działek.");
    return result?.results;
  }
  async function addSnapshot() {
    const mapNode = getMapNode();
    if (!mapNode || busy) return;
    mapProblem = "";
    const saved = snapshots.length;
    const result = await run("Zapisywanie widoku mapy…", async publish => {
      const viewKey = getViewKey();
      const notices = await waitForReportLayers(() => getMapNode() === mapNode && getViewKey() === viewKey
        ? getLayerStates() : null, {
        signal: lifetime.signal,
        onWait(layers) {
          const message = "Czekam na warstwy mapy: " + layers.join(", ") + ".";
          if (status.textContent !== message) publish(message, "progress");
        },
      });
      if (!notices) return { message: "Widok mapy się zmienił. Dodaj go ponownie.", state: "warning" };
      publish("Zapisywanie widoku mapy…", "progress");
      const state = getDzialkiState();
      const map = await capture(mapNode, lifetime.signal);
      lifetime.signal.throwIfAborted();
      // Awaria serwera miasta nie blokuje zapisu. Raport pomija wtedy nazwę i legendę tej warstwy.
      const ownershipMissing = state.thematicLayers.ownership && !map.visiblePlanningLayers.includes("ownership");
      const reasons = [...new Set([...(ownershipMissing ? ["Mapa własności nie jest widoczna na zapisanym obrazie."] : []), ...map.notices, ...notices])];
      snapshots.push({ ...map, planDrawing: planDrawing(map.drawingParcelId), notices: reasons, layers: reportMapLayers(state, map),
        legends: reportMapLegends(state, planningHelp, map.visiblePlanningLayers, map.slopeStep, map.ownership) });
      return reasons.length
        ? { message: "Dodano widok mapy. " + reasons[0], state: "warning" }
        : { message: "Dodano widok mapy do raportu." };
    }, "Nie udało się zapisać widoku mapy. Spróbuj ponownie po wczytaniu warstw.", true);
    if (result && !lifetime.signal.aborted && snapshots.length === saved) mapProblem = result.message;
    return result;
  }
  const unsubscribe = verification.subscribe(() => { renderUnit(); if (hasDraft()) publishDraft(); });
  const unsubscribeSymbols = subscribePlanSymbols(id => {
    if (!parcels.some(parcel => parcel.id === id)) return;
    render();
    publishDraft();
  });
  render();
  draftView = { readEntry, update() { render(); if (hasDraft()) publishDraft(); } };
  return { refresh: render, hasDraft, addParcel, addParcelList, addSnapshot, task: () => busy ? currentTask : null, cleanup() {
    lifetime.abort();
    unsubscribe();
    unsubscribeSymbols();
    hideMapNotice();
    if (mapViewport) notice.remove();
  } };
}
