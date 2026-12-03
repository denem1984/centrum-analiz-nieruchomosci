import { encodeContext } from "../../context.js";
import { propertyVerification } from "../../location/property-verification.js";
import { getDzialkiState } from "./state.js";
import { collectReportParcel, parcelUnitReport, reportMapLayers, reportMapLegends } from "./report-data.js";
import { captureReportMap } from "./report-snapshot.js";
import { downloadParcelPdf } from "./report-pdf.js";
import { waitForReportLayers } from "./report-readiness.js";

// Draft belongs to the current application session, including tab changes (D15).
const parcels = [];
const snapshots = [];
let unitChoice = { key: null, checked: false };

export function mountParcelPdf(container, { getMapNode, getViewKey, getLayerStates, planningHelp,
  readParcel = collectReportParcel, capture = captureReportMap, download = downloadParcelPdf,
  verification = propertyVerification }) {
  const { ownerDocument: document } = container;
  const lifetime = new AbortController();
  let busy = false;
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
  includeUnit.addEventListener("change", () => { unitChoice.checked = includeUnit.checked; });
  unitLabel.append(includeUnit, node("span", "Dołącz dane lokalu ze Startu"));
  const unitAddress = node("p"), unitHint = node("p");
  unitAddress.id = "dzialki-pdf-unit-address";
  unitHint.id = "dzialki-pdf-unit-hint";
  unitBlock.append(unitLabel, unitAddress, unitHint);
  root.append(unitBlock);
  const save = button(root, "dzialki-pdf-save", "Pobierz PDF", () => run("Tworzenie PDF…", async () => {
    const { location, state } = verification.get();
    const unit = !unitBlock.hidden && includeUnit.checked ? parcelUnitReport(location, state) : null;
    await download(parcels, snapshots, lifetime.signal, unit);
    return "PDF gotowy do pobrania.";
  }, "Nie udało się utworzyć PDF. Spróbuj ponownie."));
  const clear = button(root, "dzialki-pdf-clear", "Wyczyść listę", () => {
    parcels.length = snapshots.length = 0;
    status.textContent = "Wyczyszczono listę raportu.";
    render();
  });
  const status = node("p");
  status.id = "dzialki-pdf-status";
  status.setAttribute("role", "status");
  root.append(status);
  container.append(root);

  function renderList(list, items, kind, labelFor) {
    list.replaceChildren();
    if (!items.length) list.append(node("li", "Brak pozycji."));
    for (const [index, item] of items.entries()) {
      const label = labelFor(item, index);
      const li = node("li", label);
      const remove = button(li, "dzialki-pdf-remove-" + kind + "-" + index, "Usuń", () => {
        items.splice(index, 1);
        status.textContent = "Usunięto pozycję z raportu.";
        render();
        (document.getElementById(remove.id) ?? (clear.disabled ? addMap : clear)).focus();
      });
      remove.disabled = busy;
      remove.setAttribute("aria-label", "Usuń " + label);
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
    unitHint.textContent = match ? "Punkt adresowy leży na działce dodanej do raportu."
      : "Zaznacz, jeśli raport dotyczy działki lub widoku mapy dla tego adresu.";
  }
  function render() {
    add.disabled = busy || !getDzialkiState().selectedParcel;
    addMap.disabled = busy || !getMapNode();
    save.disabled = clear.disabled = busy || (!parcels.length && !snapshots.length);
    renderList(parcelList, parcels, "parcel", parcel => parcel.id);
    renderList(snapshotList, snapshots, "map", (map, i) => "Widok " + (i + 1) + " · " + map.layers[0] + (map.notices.length ? " · niepełny" : ""));
    renderUnit();
  }
  async function run(progress, operation, failure) {
    if (busy || lifetime.signal.aborted) return;
    busy = true;
    status.textContent = progress;
    render();
    try {
      const message = await operation();
      if (!lifetime.signal.aborted) status.textContent = message;
    } catch {
      if (!lifetime.signal.aborted) status.textContent = failure;
    } finally {
      busy = false;
      if (!lifetime.signal.aborted) render();
    }
  }
  function addParcel(input) {
    return run("Pobieranie danych działki do raportu…", async () => {
      const { location } = verification.get();
      const point = location?.kind === "adres" ? location.point : null;
      const addressPoint = point?.role === "address" ? { lat: point.lat, lng: point.lon } : undefined;
      const parcel = await readParcel({ ...input, addressPoint, signal: lifetime.signal });
      lifetime.signal.throwIfAborted();
      if (!parcel) return "Nie znaleziono działki w tym miejscu.";
      const entry = { ...parcel, addressContext: parcel.matchesAddress ? encodeContext(location).encoded : null };
      const existing = parcels.findIndex(item => item.id === parcel.id);
      if (existing >= 0) parcels[existing] = entry;
      else parcels.push(entry);
      return "Działka " + parcel.id + " jest na liście raportu.";
    }, "Nie udało się pobrać działki do raportu. Spróbuj ponownie.");
  }
  function addSnapshot() {
    const mapNode = getMapNode();
    if (!mapNode) return;
    return run("Zapisywanie widoku mapy…", async () => {
      const viewKey = getViewKey();
      const notices = await waitForReportLayers(() => getMapNode() === mapNode && getViewKey() === viewKey
        ? getLayerStates() : null, {
        signal: lifetime.signal,
        onWait(layers) {
          const message = "Czekam na warstwy mapy: " + layers.join(", ") + ".";
          if (status.textContent !== message) status.textContent = message;
        },
      });
      if (!notices) return "Widok mapy się zmienił. Dodaj go ponownie.";
      status.textContent = "Zapisywanie widoku mapy…";
      const state = getDzialkiState();
      const map = await capture(mapNode, lifetime.signal);
      lifetime.signal.throwIfAborted();
      map.notices.push(...notices);
      snapshots.push({ ...map, layers: reportMapLayers(state), legends: reportMapLegends(state, planningHelp, map.visiblePlanningLayers) });
      return map.notices.length ? "Dodano niepełny widok mapy. PDF wskaże braki." : "Dodano widok mapy do raportu.";
    }, "Nie udało się zapisać widoku mapy. Spróbuj ponownie po wczytaniu warstw.");
  }
  const unsubscribe = verification.subscribe(renderUnit);
  render();
  return { refresh: render, addParcel, addSnapshot, cleanup() { lifetime.abort(); unsubscribe(); } };
}
