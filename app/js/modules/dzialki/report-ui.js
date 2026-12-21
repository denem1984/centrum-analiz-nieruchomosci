import { encodeContext } from "../../context.js";
import { propertyVerification } from "../../location/property-verification.js";
import { getDzialkiState } from "./state.js";
import { collectReportParcel, parcelUnitReport, reportMapLayers, reportMapLegends } from "./report-data.js";
import { captureReportMap, printWrosipMap } from "./report-snapshot.js";
import { downloadParcelPdf } from "./report-pdf.js";
import { waitForReportLayers } from "./report-readiness.js";

// Draft belongs to the current application session, including tab changes (D15).
const parcels = [];
const snapshots = [];
let unitChoice = { key: null, checked: false };
let draftLocation;

export function setParcelReportLocation(key) {
  if (draftLocation === key) return;
  draftLocation = key;
  parcels.length = snapshots.length = 0;
  unitChoice = { key: null, checked: false };
}

async function readReportImage(file, document, signal) {
  const bitmap = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { image: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
  } finally { bitmap.close(); }
}

export function mountParcelPdf(container, { mapViewport, getMapNode, getViewKey, getLayerStates, planningHelp,
  readParcel = collectReportParcel, capture = captureReportMap, download = downloadParcelPdf,
  verification = propertyVerification, readImage = readReportImage, printOwnershipMap = printWrosipMap, onDraft = () => {} }) {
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
  const add = button(root, "dzialki-pdf-add-parcel", "Dodaj wyszukaną działkę", () => {
    const selection = getDzialkiState().selectedParcel;
    if (selection) addParcel({ selection });
  });
  const addMap = button(root, "dzialki-pdf-add-map", "Dodaj widok mapy", () => addSnapshot());
  const ownershipFiles = node("fieldset");
  ownershipFiles.hidden = true;
  ownershipFiles.append(node("legend", "Mapa własności WroSIP z plików"),
    node("p", "Wybierz zapisany obraz mapy oraz odpowiadający mu obraz legendy. Pliki są przetwarzane na tym urządzeniu."));
  function imageInput(id, text) {
    const label = node("label", text);
    const input = node("input");
    input.id = id;
    input.type = "file";
    input.accept = "image/png,image/jpeg";
    label.htmlFor = id;
    input.addEventListener("change", render);
    ownershipFiles.append(label, input);
    return input;
  }
  const mapFile = imageInput("dzialki-pdf-ownership-map", "Obraz mapy");
  const legendFile = imageInput("dzialki-pdf-ownership-legend", "Obraz legendy");
  const addOwnershipFiles = button(ownershipFiles, "dzialki-pdf-ownership-add", "Dodaj mapę z legendą", () => {
    const map = mapFile.files?.[0], legend = legendFile.files?.[0];
    if (!map || !legend) return;
    void run("Wczytywanie obrazów mapy i legendy…", async () => {
      for (const file of [map, legend]) {
        if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 15 * 1024 * 1024) {
          return { message: "Wybierz pliki PNG lub JPG o rozmiarze do 15 MB każdy.", state: "warning" };
        }
      }
      const [image, ownershipLegend] = await Promise.all([map, legend].map(file => readImage(file, document, lifetime.signal)));
      lifetime.signal.throwIfAborted();
      snapshots.push({ ...image, ownershipLegend, layers: ["Mapa własności WroSIP"],
        attributions: "Źródło warstwy własności: Powiat Wrocławski · www.wrosip.pl", legends: [] });
      mapFile.value = legendFile.value = "";
      ownershipFiles.hidden = true;
      return { message: "Dodano mapę własności z legendą do raportu." };
    }, "Nie udało się odczytać obrazu mapy lub legendy.", true);
  });
  root.append(ownershipFiles);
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
  const save = button(root, "dzialki-pdf-save", "Pobierz PDF", () => run("Tworzenie PDF…", async () => {
    await download(parcels, snapshots, lifetime.signal, currentUnit());
    return { message: "PDF gotowy do pobrania." };
  }, "Nie udało się utworzyć PDF. Spróbuj ponownie."));
  save.setAttribute("aria-describedby", exportNotice.id);
  const clear = button(root, "dzialki-pdf-clear", "Wyczyść listę", () => {
    parcels.length = snapshots.length = 0;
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
  const chooseImages = button(notice, "dzialki-report-ownership-files", "Wybierz obrazy", () => {
    hideMapNotice();
    mapFile.focus();
  });
  chooseImages.hidden = true;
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
      if (item.notices?.length) {
        const details = node("details");
        const summary = node("summary", "Ograniczenia zapisu");
        const reasons = node("ul");
        reasons.append(...item.notices.map(reason => node("li", reason)));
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
  function publishDraft() {
    onDraft(hasDraft() ? { parcels, snapshots, unitReport: currentUnit() } : null);
  }
  function render() {
    add.disabled = busy || !getDzialkiState().selectedParcel;
    addMap.disabled = busy || !getMapNode();
    addOwnershipFiles.disabled = busy || !mapFile.files?.length || !legendFile.files?.length;
    save.disabled = clear.disabled = busy || (!parcels.length && !snapshots.length);
    renderList(parcelList, parcels, "parcel", parcel => parcel.id);
    renderList(snapshotList, snapshots, "map", (map, i) => "Widok " + (i + 1) + " · " + map.layers[0]);
    const hasLimits = [...parcels, ...snapshots].some(item => item.notices?.length);
    exportNotice.hidden = !hasLimits;
    exportNotice.textContent = hasLimits ? "Sprawdź ograniczenia zapisu przy działkach lub widokach powyżej." : "";
    renderUnit();
  }
  async function run(progress, operation, failure, onMap = false) {
    if (busy || lifetime.signal.aborted) return;
    function publish(message, state) {
      if (lifetime.signal.aborted) return;
      status.textContent = message;
      if (!onMap || !mapViewport) return;
      notice.dataset.state = state;
      noticeText.textContent = message;
      dismiss.hidden = state === "progress" || state === "success";
      chooseImages.hidden = true;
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
    } finally {
      busy = false;
      if (!lifetime.signal.aborted) { render(); publishDraft(); }
    }
  }
  async function readEntry(input, signal) {
    const { location } = verification.get();
    const point = location?.kind === "adres" ? location.point : null;
    const addressPoint = point?.role === "address" ? { lat: point.lat, lng: point.lon } : undefined;
    const parcel = await readParcel({ ...input, addressPoint, signal });
    signal.throwIfAborted();
    return parcel && { ...parcel, addressContext: parcel.matchesAddress ? encodeContext(location).encoded : null };
  }

  function storeEntry(entry) {
    const existing = parcels.findIndex(item => item.id === entry.id);
    if (existing >= 0) parcels[existing] = entry;
    else parcels.push(entry);
  }

  function addParcel(input) {
    return run("Pobieranie danych działki do raportu…", async () => {
      const parcel = await readEntry(input, lifetime.signal);
      if (!parcel) return { message: "Nie znaleziono działki w tym miejscu.", state: "warning" };
      storeEntry(parcel);
      return {
        message: "Działka " + parcel.id + " jest na liście raportu." + (parcel.notices?.length ? " " + parcel.notices[0] : ""),
        state: parcel.notices?.length ? "warning" : "success",
      };
    }, "Nie udało się pobrać działki do raportu. Spróbuj ponownie.", true);
  }

  async function addParcelList(entries, { resolve, select, onProgress, signal }) {
    const result = await run("Pobieranie działek z listy…", async () => {
      const batchSignal = AbortSignal.any([lifetime.signal, signal]);
      const results = [];
      const existing = new Set(parcels.map(parcel => parcel.id));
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
            if (parcel?.id === entry.id) return { id: entry.id, state: "added", selection, parcel };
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
  function addSnapshot() {
    const mapNode = getMapNode();
    if (!mapNode) return;
    return run("Zapisywanie widoku mapy…", async publish => {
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
      if (state.thematicLayers.ownership && !map.visiblePlanningLayers.includes("ownership")) {
        if (map.countyOwnershipOmitted) ownershipFiles.hidden = false;
        return { message: map.countyOwnershipOmitted
          ? "Osobny PDF zapiszesz przy warstwie WroSIP. Aby dołączyć mapę do raportu działki, wybierz obrazy mapy i legendy."
          : "Mapa własności nie jest widoczna na zapisanym obrazie. Poczekaj na dane lub zmień przybliżenie i spróbuj ponownie.",
        state: "warning", offerOwnershipFiles: map.countyOwnershipOmitted };
      }
      const reasons = [...new Set([...map.notices, ...notices])];
      snapshots.push({ ...map, notices: reasons, layers: reportMapLayers(state, map),
        legends: reportMapLegends(state, planningHelp, map.visiblePlanningLayers, map.slopeStep) });
      return reasons.length
        ? { message: "Dodano widok mapy. " + reasons[0], state: "warning" }
        : { message: "Dodano widok mapy do raportu." };
    }, "Nie udało się zapisać widoku mapy. Spróbuj ponownie po wczytaniu warstw.", true).then(result => {
      if (result?.offerOwnershipFiles && !lifetime.signal.aborted) chooseImages.hidden = false;
      return result;
    });
  }
  function printOwnership() {
    const mapNode = getMapNode();
    if (!mapNode) return;
    return run("Przygotowywanie mapy WroSIP i legendy…", async () => {
      const key = getViewKey();
      const currentLayers = () => getMapNode() === mapNode && getViewKey() === key ? getLayerStates() : null;
      const layers = await waitForReportLayers(currentLayers, { signal: lifetime.signal });
      const ownership = currentLayers()?.find(({ label }) => label === "Mapa własności");
      if (!layers || ownership?.state !== "complete") {
        return { message: "Poczekaj na wczytanie mapy WroSIP i spróbuj ponownie.", state: "warning" };
      }
      const ids = getDzialkiState().selectedMapParcels.map(item => item.parcel.id);
      await printOwnershipMap(mapNode, ids, lifetime.signal);
      return { message: "Przygotowano widok mapy z legendą. W oknie drukowania wybierz „Zapisz jako PDF”." };
    }, "Nie udało się przygotować mapy WroSIP lub legendy. Spróbuj ponownie po wczytaniu warstwy.", true);
  }
  const unsubscribe = verification.subscribe(() => { renderUnit(); if (hasDraft()) publishDraft(); });
  render();
  return { refresh: render, hasDraft, addParcel, addParcelList, addSnapshot, printOwnership, cleanup() {
    lifetime.abort();
    unsubscribe();
    hideMapNotice();
    if (mapViewport) notice.remove();
  } };
}
