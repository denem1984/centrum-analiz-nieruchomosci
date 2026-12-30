import { contextStore, validateContext } from "../context.js";
import { loadLeaflet } from "../modules/dzialki/leaflet-loader.js";
import { loadPlanningProjection } from "../modules/dzialki/planning-projection.js";
import { compareChoices, createStartClient, normalizedName, provinceCodes, sortPlaces, wholeCity } from "./start-client.js";
import { locationLine, parcelParts } from "./shared.js";
import { mountMapLayerPanel } from "./map-layer-panel.js";
import { POLAND_VIEW, locationMapView } from "./map-view.js";
import { enablePreciseMapZoom, MAP_ZOOM_OPTIONS } from "./map-zoom.js";
import { addDashboardIcon } from "../dashboard-icons.js";
import { mountVerification } from "./verification-ui.js";

const precision = {
  area: "Granica gminy · Państwowy Rejestr Granic",
  place: "Punkt orientacyjny miejscowości · GUGiK",
  street: "Punkt orientacyjny ulicy · GUGiK",
  address: "Punkt adresowy · GUGiK",
  parcel: "Obrys działki · ULDK",
};

const START_HINT = "Wybierz obszar, wyszukaj adres lub podaj działkę.";

function streetSearchText(value) {
  return normalizedName(value).replace(/^(?:ulica|ul|aleja|aleje|al|plac|pl|rondo|osiedle|os|skwer|bulwar)[.\s]+/, "")
    .replace(/\s+/g, " ").trim();
}

export function mountSharedStart(container, ctx) {
  const document = container.ownerDocument;
  const window = document.defaultView;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const project = () => loadPlanningProjection(document, window, { inverse: true });
  const client = createStartClient({ signal, project });
  let dataClient = client;
  let units = new Map();
  let active;
  let map;
  let layer;
  let visible;
  let leaflet;
  let selectedPlace;
  let choices = new Map();
  let streets = [];
  let districts = [];
  let updateId = 0;

  function element(tag, parent, text, id) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (id) node.id = "start-" + id;
    parent.append(node);
    return node;
  }
  function field(tag, parent, text, id) {
    const label = element("label", parent, text);
    const node = element(tag, label, "", id);
    return { node, label };
  }
  function group(parent, title) {
    const fieldset = element("fieldset", parent);
    fieldset.className = "dashboard-field-group";
    element("legend", fieldset, title);
    return fieldset;
  }
  function optionList(select, rows, placeholder, value = "", compare = compareChoices) {
    const placeholderNode = document.createElement("option");
    placeholderNode.value = "";
    placeholderNode.textContent = placeholder;
    const options = [...rows].sort(compare).map((row) => {
      const option = document.createElement("option");
      option.value = row.value;
      option.textContent = row.label;
      return option;
    });
    select.replaceChildren(placeholderNode, ...options);
    select.value = value;
  }
  // Przycisk ponawia to, czego nie udało się wczytać, bez odświeżania strony i bez zmiany wyboru w formularzu.
  function retryButton(parent, id) {
    const button = element("button", parent, "Spróbuj ponownie", id);
    button.type = "button";
    button.className = "dashboard-action";
    button.hidden = true;
    let again;
    button.addEventListener("click", () => { button.hidden = true; again?.(); });
    return { offer(action) { again = action; button.hidden = false; }, hide() { button.hidden = true; } };
  }
  const layout = element("section", container);
  layout.className = "dashboard-layout";
  const column = element("div", layout);
  column.className = "shared-start-sidebar";
  const form = element("form", column, "", "form");
  form.className = "shared-start-form dashboard-card";
  const formTitle = element("h3", form, "Wyszukiwanie lokalizacji");
  formTitle.className = "dashboard-section-title";
  addDashboardIcon(formTitle, "search");
  if (ctx.startDemo) {
    const demoNote = element("p", form, "Podgląd: słowniki TERYT i przykładowa geometria dla miejskiego Olsztyna, al. Warszawskiej i działki 286201_1.0001.12/3.");
    demoNote.className = "shared-start-demo";
  }
  const mode = field("select", form, "Co chcesz wyszukać?", "mode").node;
  optionList(mode, [
    { value: "area", label: "Obszar" }, { value: "address", label: "Miejscowość lub adres" }, { value: "parcel", label: "Działka" },
  ], "Wybierz sposób wyszukiwania");
  const direct = field("input", form, "Pełny identyfikator działki", "parcel-id");
  direct.node.maxLength = 64;
  direct.node.placeholder = "np. 000000_1.0001.12/3";
  const adminFields = group(form, "Obszar administracyjny");
  const voiv = field("select", adminFields, "Województwo", "voiv").node;
  const county = field("select", adminFields, "Powiat", "county").node;
  const commune = field("select", adminFields, "Gmina / jednostka ewidencyjna", "commune").node;
  const district = field("select", adminFields, "Obręb", "district");
  const number = field("input", adminFields, "Numer działki (opcjonalny)", "parcel-number");
  number.node.maxLength = 32;
  const extra = field("input", form, "Uzupełnij miejscowość i adres", "extra");
  extra.node.type = "checkbox";
  extra.label.className = "shared-check";
  const address = group(form, "Miejscowość i adres");
  const placeQuery = field("input", address, "Nazwa miejscowości", "place-query").node;
  placeQuery.maxLength = 100;
  const findPlace = element("button", address, "Znajdź miejscowość", "find-place");
  findPlace.type = "button";
  findPlace.className = "dashboard-action";
  addDashboardIcon(findPlace, "search");
  const placeOption = field("select", address, "Wybierz miejscowość", "place").node;
  const streetFilter = field("input", address, "Filtruj ulice", "street-filter");
  streetFilter.node.type = "search";
  streetFilter.node.maxLength = 100;
  streetFilter.node.autocomplete = "off";
  streetFilter.node.placeholder = "Wpisz część nazwy ulicy";
  streetFilter.node.setAttribute("aria-controls", "start-street");
  const street = field("select", address, "Ulica (opcjonalnie)", "street");
  const streetHint = element("p", address, "Pozostaw ulicę i numer puste, aby analizować całą miejscowość.", "street-hint");
  street.node.setAttribute("aria-describedby", streetHint.id);
  const house = field("input", address, "Numer adresowy (opcjonalny)", "house");
  house.node.maxLength = 24;
  const submit = element("button", form, "Ustal lokalizację", "submit");
  submit.type = "submit";
  submit.className = "dashboard-action";
  addDashboardIcon(submit, "location");
  const status = element("p", form, "Wczytywanie słownika TERYT…", "status");
  status.setAttribute("role", "status");
  const retry = retryButton(form, "retry");
  const selection = element("p", form, "Nie wybrano lokalizacji.", "selection");
  selection.setAttribute("aria-live", "polite");
  const unmountVerification = mountVerification(column);
  const mapSection = element("div", layout);
  mapSection.className = "shared-start-map dashboard-card";
  const mapHead = element("div", mapSection);
  mapHead.className = "map-card-head";
  const mapTitle = element("h3", mapHead, "Lokalizacja na mapie");
  mapTitle.className = "dashboard-section-title";
  addDashboardIcon(mapTitle, "dzialki");
  const mapLayers = element("div", mapHead, "", "map-layers");
  const canvas = element("div", mapSection, "", "map");
  canvas.setAttribute("aria-label", "Mapa wybranej lokalizacji");
  const caption = element("p", mapSection, "Wybierz lokalizację, aby zobaczyć ją na mapie.", "map-caption");
  const mapRetry = retryButton(mapSection, "map-retry");
  let unmountLayers;

  function report(text) { status.textContent = text; }
  function cancel() {
    active?.abort();
    updateId += 1;
    retry.hide();
  }
  // Bez słownika gmin formularz nie działa, więc po odmowie wczytuje go też każda następna czynność.
  let unitsTask;
  function loadUnits() {
    unitsTask ??= dataClient.units().then((rows) => {
      units = rows;
      if (!signal.aborted) optionList(voiv, adminChoices(2), "Wybierz województwo");
    }).catch((error) => { unitsTask = null; throw error; });
    return unitsTask;
  }
  async function run(task, onError = report) {
    cancel();
    active = new AbortController();
    const request = active;
    const id = updateId;
    const current = () => !signal.aborted && id === updateId;
    submit.disabled = true;
    try {
      if (!units.size) await loadUnits();
      if (current()) await task(request.signal, current);
    } catch (error) { if (current()) onError(error.message || "Nie udało się przygotować lokalizacji."); }
    finally { if (current()) submit.disabled = false; }
  }

  const unitName = (code) => units.get(code)?.name ?? code;
  function adminChoices(length, prefix = "") {
    return [...units].filter(([code]) => code.length === length && code.startsWith(prefix))
      .map(([value, { name, type }]) => ({ value, label: length === 7 ? name + " · " + type : name }));
  }
  function admin(terc) {
    const canonical = units.get(terc)?.canonical;
    if (!canonical) throw new Error("Jednostka nie występuje w słowniku TERYT. Sprawdź identyfikator.");
    const ww = terc.slice(0, 2);
    const pp = terc.slice(0, 4);
    return {
      voivodeship: { code: ww, name: unitName(ww).toLocaleLowerCase("pl") },
      powiat: { code: pp, name: unitName(pp) },
      gmina: { terc7: terc, name: unitName(terc), kind: [1, 2, 3].includes(Number(terc.at(-1))) ? Number(terc.at(-1)) : null },
      ...(canonical !== terc && { canonicalGmina: { terc7: canonical, name: unitName(canonical) } }),
      ...(units.get(canonical)?.bdl && { bdlUnitId: units.get(canonical).bdl }),
    };
  }
  function showAdmin(ww, pp = "", terc = "") {
    voiv.value = ww;
    optionList(county, ww ? adminChoices(4, ww) : [], "Wybierz powiat", pp);
    optionList(commune, pp ? adminChoices(7, pp) : [], "Wybierz gminę lub jednostkę", terc);
    county.disabled = !ww;
    commune.disabled = !pp;
  }
  function clearPlace() {
    selectedPlace = null;
    choices.clear();
    optionList(placeOption, [], "Najpierw znajdź miejscowość");
    resetStreetOptions("Wybierz miejscowość");
  }
  function resetStreetOptions(placeholder) {
    streets = [];
    streetFilter.node.value = "";
    streetFilter.node.disabled = street.node.disabled = true;
    optionList(street.node, [], placeholder);
    house.node.value = "";
    house.node.disabled = true;
  }
  function refreshStreetOptions(selected = "") {
    const term = streetSearchText(streetFilter.node.value);
    const options = streets.filter(([, name]) => streetSearchText(name).includes(term));
    const keepSelection = options.some(([id]) => id === selected);
    optionList(street.node, options.map(([value, label]) => ({ value, label })),
      !streets.length ? "Brak ulic w słowniku ULIC" : !options.length ? "Brak pasujących ulic" : "Bez ulicy",
      keepSelection ? selected : "");
    streetFilter.node.disabled = streets.length === 0;
    street.node.disabled = options.length === 0;
    // Numer bez ulicy to adres we wsi. Filtr bez wybranej ulicy oznacza, że wybór jeszcze trwa.
    house.node.disabled = !keepSelection && Boolean(term);
    if (house.node.disabled || selected && !keepSelection) house.node.value = "";
  }
  function clearDistrict() {
    district.label.hidden = mode.value !== "parcel";
    districts = [];
    optionList(district.node, [], "Wybierz jednostkę ewidencyjną");
    number.node.value = "";
  }
  function syncMode() {
    const isParcel = mode.value === "parcel";
    adminFields.hidden = submit.hidden = !mode.value;
    direct.label.hidden = !isParcel;
    district.label.hidden = !isParcel;
    number.label.hidden = !isParcel;
    extra.label.hidden = !isParcel;
    address.hidden = !mode.value || isParcel && !extra.node.checked;
    streetFilter.label.hidden = mode.value === "area";
    street.label.hidden = mode.value === "area";
    streetHint.hidden = mode.value !== "address";
    house.label.hidden = mode.value === "area";
  }
  async function readDistricts(terc, request, current, selected = "") {
    if (!terc) return;
    const rows = (await dataClient.districts(terc, request))
      .filter(({ code }) => parcelParts(code + ".1")?.terc === terc);
    if (!current()) return;
    districts = rows;
    optionList(district.node, rows.map(({ code, name }) => ({ value: code, label: name + " · " + code.split(".")[1] })),
      rows.length ? "Wybierz obręb (opcjonalnie)" : "Brak obrębów w tej jednostce", selected);
  }
  async function readStreets(row, request, current, selected = "") {
    if (mode.value === "area" || !row) return;
    const rows = await dataClient.streets(row[2].slice(0, 2), row[0]);
    if (!current() || request.aborted) return;
    streets = rows;
    refreshStreetOptions(selected);
  }
  function showMap(result, animate = false) {
    const wasLocated = Boolean(visible?.point || visible?.geometry);
    visible = result;
    caption.textContent = result?.description
      ? (ctx.startDemo ? "Podgląd przykładowy · " : "") + result.description
      : "Wybierz lokalizację, aby zobaczyć ją na mapie.";
    if (!map) return;
    map.stop();
    const fly = animate && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (fly && !wasLocated) map.setView(POLAND_VIEW.center, POLAND_VIEW.zoom, { animate: false });
    layer?.remove();
    layer = null;
    if (result?.geometry) {
      layer = leaflet.geoJSON(result.geometry, { style: {
        color: "#1557ff", weight: 3, fillColor: "#1557ff", fillOpacity: 0.15,
      } }).addTo(map);
      const options = { padding: [26, 26], maxZoom: 18, animate: fly, duration: 1.5 };
      if (fly) map.flyToBounds(layer.getBounds(), options);
      else map.fitBounds(layer.getBounds(), options);
    } else if (result?.point) {
      const { center, zoom } = locationMapView(result.point);
      layer = leaflet.circleMarker(center, { color: "#fff", weight: 3, fillColor: "#1557ff", fillOpacity: 1, radius: 10 }).addTo(map);
      if (fly) map.flyTo(center, zoom, { duration: 1.5 });
      else map.setView(center, zoom, { animate: false });
    } else map.setView(POLAND_VIEW.center, POLAND_VIEW.zoom, { animate: false });
  }
  async function buildResult(request) {
    const raw = direct.node.value.trim();
    const districtValue = districts.find(({ code }) => code === district.node.value);
    const numberValue = number.node.value.trim();
    const isParcel = mode.value === "parcel";
    const parts = isParcel && (raw ? parcelParts(raw) : numberValue ? parcelParts(district.node.value + "." + numberValue) : null);
    if (isParcel && (raw || numberValue) && !parts) throw new Error("Podaj poprawny identyfikator albo wybierz obręb i wpisz numer działki.");
    const row = (!isParcel || extra.node.checked) ? selectedPlace : null;
    const terc = parts?.terc || row?.[2] || commune.value;
    if (!terc) throw new Error("Wybierz gminę, znajdź miejscowość lub podaj pełny identyfikator działki.");
    if (row && units.get(row[2])?.canonical !== units.get(terc)?.canonical) {
      throw new Error("Podana miejscowość należy do innej gminy niż działka.");
    }
    if (mode.value === "address" && !row) throw new Error("Najpierw znajdź i wybierz miejscowość.");
    if (mode.value === "area" && placeQuery.value.trim() && !row) throw new Error("Wybierz miejscowość z wyników albo wyczyść jej nazwę.");
    const code = mode.value === "area" ? null : streets.find(([id]) => id === street.node.value);
    if (mode.value === "address" && !code && streetFilter.node.value.trim()) {
      throw new Error("Wybierz ulicę z listy albo wyczyść filtr, aby zatwierdzić całą miejscowość.");
    }
    const unit = admin(terc);
    const addressNumber = house.node.value.trim();
    const place = row ? { simc7: row[0], name: row[1], terc7: row[2], ...(!code && addressNumber && { number: addressNumber }) } : null;
    const streetValue = place && code
      ? { ulic5: code[0], name: code[1], simc7: place.simc7, ...(addressNumber && { number: addressNumber }) } : null;
    const location = {
      version: "2", source: "start", match: "exact", ...unit,
      kind: parts ? "dzialka" : isParcel && districtValue ? "obreb" : streetValue || place?.number ? "adres" : place ? "miejscowosc" : "gmina",
      ...(place && { place }), ...(streetValue && { street: streetValue }),
    };
    let geometry;
    let warning;
    let failed = false;
    if (parts) {
      const parcel = await dataClient.parcel(parts.districtId, parts.number, request);
      if (!parcel || parcel.id !== parts.districtId + "." + parts.number) throw new Error("ULDK nie potwierdził działki o tym identyfikatorze.");
      location.district = { id: parts.districtId, name: parcel.region || parts.districtId.split(".")[1] };
      location.parcel = { id: parcel.id };
      location.point = { ...parcel.extent.center, role: "parcel", crs: "EPSG:4326" };
      geometry = parcel.geometry;
    } else {
      if (isParcel && districtValue) location.district = { id: districtValue.code, name: districtValue.name };
      if (place && !isParcel) {
        const target = streetValue ?? (place.number ? { ulic5: null, number: place.number } : null);
        try { location.point = await dataClient.address(place, target, request); }
        catch { request.throwIfAborted(); failed = true; }
        if (failed) warning = "Usługa adresowa GUGiK nie odpowiedziała. Zapisano lokalizację bez dokładnego punktu. Kliknij „Ustal lokalizację”, aby spróbować ponownie.";
        else if (!location.point) warning = "GUGiK nie potwierdził jednoznacznego punktu. Zapisano kody wybranej lokalizacji.";
      }
      if (!location.point) {
        try {
          const area = await dataClient.area(units.get(terc).canonical, request);
          if (area) ({ geometry, point: location.point } = area);
        } catch { request.throwIfAborted(); failed = true; }
        if (!geometry && !warning) warning = "Nie udało się pobrać granicy. Zapisano kody wybranej lokalizacji."
          + (failed ? " Kliknij „Ustal lokalizację”, aby spróbować ponownie." : "");
      }
      if (location.district && geometry) warning = "Na mapie widoczna jest granica gminy. Obręb zapisano według identyfikatora ULDK.";
      if (!location.point) delete location.point;
    }
    return { location, geometry, warning, failed };
  }

  findPlace.addEventListener("click", () => void run(async (_request, current) => {
    const term = normalizedName(placeQuery.value);
    if (term.length < 2) { report("Wpisz co najmniej dwa znaki nazwy miejscowości."); return; }
    clearPlace();
    report("Wyszukiwanie w słowniku SIMC…");
    const prefix = commune.value || county.value || voiv.value;
    const provinces = prefix ? [prefix.slice(0, 2)] : provinceCodes;
    const places = (await Promise.all(provinces.map((code) => dataClient.places(code)))).flat();
    if (!current()) return;
    const found = places.filter((row) => (
      (row[2].startsWith(prefix) || units.get(row[2])?.canonical === prefix)
      && normalizedName(row[1]).includes(term)
    ));
    // Dzielnica z własną listą ulic to w pozostałych modułach całe miasto.
    const rows = sortPlaces([...new Set(found.map((row) => wholeCity(places, row)))], term, unitName);
    const options = rows.slice(0, 50);
    choices = new Map(options.map((row) => [row[0], row]));
    optionList(placeOption, options.map(([value, name, terc, type]) => ({
      value, label: [name, type, "gm. " + unitName(terc), "pow. " + unitName(terc.slice(0, 4)),
        unitName(terc.slice(0, 2)).toLocaleLowerCase("pl"), "SIMC " + value].join(" · "),
    })), options.length ? "Wybierz wynik" : "Brak wyników", "", () => 0);
    report(rows.length > 50 ? "Pokazano 50 wyników. Zawęź wybór województwem, powiatem lub dłuższą nazwą."
      : rows.length ? "Wybierz miejscowość z listy." : "Brak miejscowości dla tych filtrów w słowniku SIMC.");
    placeOption.focus();
  }));
  placeQuery.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); findPlace.click(); }
  });
  placeQuery.addEventListener("input", () => { cancel(); clearPlace(); submit.disabled = false; });
  const choosePlace = () => void run(async (request, current) => {
    selectedPlace = choices.get(placeOption.value);
    resetStreetOptions(selectedPlace && mode.value !== "area" ? "Wczytywanie ulic…" : "Wybierz miejscowość");
    if (!selectedPlace) return;
    const terc = selectedPlace[2];
    if (mode.value !== "parcel") showAdmin(terc.slice(0, 2), terc.slice(0, 4), terc);
    try { await readStreets(selectedPlace, request, current); }
    catch {
      if (!current()) return;
      resetStreetOptions("Nie udało się wczytać ulic");
      report("Nie udało się wczytać ulic. Wybrana miejscowość jest gotowa do zatwierdzenia.");
      retry.offer(choosePlace);
      return;
    }
    if (current()) report(mode.value !== "area" && !streets.length
      ? "Brak ulic w słowniku ULIC. Możesz podać numer domu albo zatwierdzić całą miejscowość."
      : "Możesz zatwierdzić wybraną miejscowość.");
  });
  placeOption.addEventListener("change", choosePlace);
  streetFilter.node.addEventListener("input", () => {
    cancel();
    refreshStreetOptions(street.node.value);
    submit.disabled = false;
  });
  streetFilter.node.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "Enter") return;
    event.preventDefault();
    if (street.node.disabled) return;
    if (event.key === "Enter" && street.node.children.length === 2) {
      street.node.value = street.node.children[1].value;
      street.node.dispatchEvent(new Event("change", { bubbles: true }));
    }
    street.node.focus();
  });
  street.node.addEventListener("change", () => {
    cancel();
    if (!street.node.value) {
      streetFilter.node.value = "";
      refreshStreetOptions();
    }
    house.node.value = "";
    house.node.disabled = false;
    if (mode.value === "address") report(street.node.value
      ? "Ulica wybrana. Możesz zatwierdzić lokalizację lub podać numer adresowy."
      : "Możesz zatwierdzić całą miejscowość.");
    submit.disabled = false;
  });
  for (const input of [direct.node, number.node, house.node]) {
    input.addEventListener("input", () => { cancel(); submit.disabled = false; });
  }
  district.node.addEventListener("change", () => { cancel(); number.node.value = ""; direct.node.value = ""; submit.disabled = false; });
  extra.node.addEventListener("change", () => { cancel(); clearPlace(); syncMode(); submit.disabled = false; });
  function changeAdmin(ww, pp, terc) {
    void run(async (request, current) => {
      showAdmin(ww, pp, terc);
      clearPlace();
      clearDistrict();
      direct.node.value = "";
      if (mode.value === "parcel" && terc) {
        report("Wczytywanie obrębów ULDK…");
        await readDistricts(terc, request, current);
        if (!current()) return;
      }
      report(mode.value ? "Uzupełnij pola potrzebne do wybranego sposobu wyszukiwania." : START_HINT);
    }, (message) => {
      report(units.size ? "Nie udało się wczytać obrębów." : message);
      retry.offer(() => changeAdmin(ww, pp, terc));
    });
  }
  voiv.addEventListener("change", () => changeAdmin(voiv.value, "", ""));
  county.addEventListener("change", () => changeAdmin(voiv.value, county.value, ""));
  commune.addEventListener("change", () => changeAdmin(voiv.value, county.value, commune.value));
  mode.addEventListener("change", () => { syncMode(); changeAdmin(voiv.value, county.value, commune.value); });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void run(async (request, current) => {
      report("Ustalanie lokalizacji…");
      const { location, geometry, warning } = await buildResult(request);
      if (!current()) return;
      const checked = validateContext(location);
      if (!checked.context) throw new Error(checked.reason);
      const result = ctx.setContext(checked.context);
      if (!result.context) throw new Error(result.reason);
      showMap({ geometry, point: location.point, description: location.point ? precision[location.point.role] : warning }, true);
      report(warning ?? "");
    });
  });

  const unsubscribe = contextStore.subscribe((value) => {
    if (value.kind === "nieokreslona") {
      cancel();
      placeQuery.value = "";
      mode.value = "";
      extra.node.checked = false;
      syncMode();
      changeAdmin("", "", "");
      showMap(null);
    }
    selection.textContent = locationLine(value.kind === "nieokreslona" ? null : value);
  });

  syncMode();
  clearPlace();
  clearDistrict();
  showAdmin("");
  submit.disabled = true;
  const saved = ctx.location;
  if (saved) {
    selection.textContent = locationLine(saved);
    if (saved.point) showMap({ point: saved.point, description: precision[saved.point.role] + " · zapisane położenie" });
  }
  function openMap() {
    void loadLeaflet({ document, window }).then((L) => {
      if (signal.aborted) return;
      leaflet = L;
      map = L.map(canvas, MAP_ZOOM_OPTIONS)
        .setView(POLAND_VIEW.center, POLAND_VIEW.zoom);
      enablePreciseMapZoom(map);
      showMap(visible);
      if (!ctx.startDemo) unmountLayers = mountMapLayerPanel(mapLayers, map, L);
    }).catch(() => {
      if (signal.aborted) return;
      caption.textContent = "Nie udało się załadować mapy.";
      if (!map) mapRetry.offer(() => { showMap(visible); openMap(); });
    });
  }
  if (window) openMap();
  const openForm = async () => {
    if (ctx.startDemo) {
      const { demoStartClient } = await import("./start-demo.js");
      dataClient = demoStartClient(client);
    }
    await loadUnits();
    if (signal.aborted) return;
    if (!saved || updateId) {
      report(START_HINT);
      submit.disabled = false;
      return;
    }
    restore();
  };
  const restore = () => void run(async (request, current) => {
    const { voivodeship, powiat, gmina, parcel, place, district: savedDistrict, street: savedStreet } = saved;
    mode.value = parcel || savedDistrict ? "parcel" : savedStreet || place?.number ? "address" : "area";
    extra.node.checked = Boolean(place);
    showAdmin(voivodeship.code, powiat.code, gmina.terc7);
    syncMode();
    if (parcel) direct.node.value = parcel.id;
    if (savedDistrict) {
      districts = [{ code: savedDistrict.id, name: savedDistrict.name }];
      optionList(district.node, [{ value: savedDistrict.id, label: savedDistrict.name }], "Wybierz obręb", savedDistrict.id);
    }
    if (place) {
      placeQuery.value = place.name;
      selectedPlace = [place.simc7, place.name, place.terc7 ?? gmina.terc7];
      choices = new Map([[place.simc7, selectedPlace]]);
      optionList(placeOption, [{ value: place.simc7, label: place.name }], "Wybierz miejscowość", place.simc7);
      await readStreets(selectedPlace, request, current, savedStreet?.ulic5);
      if (!current()) return;
      house.node.value = (savedStreet ?? place).number ?? "";
    }
    report("Wczytano wspólną lokalizację.");
    try {
      const result = await buildResult(request);
      // Po odmowie usługi na mapie zostaje zapisane położenie zamiast granicy gminy.
      if (current() && !(result.failed && saved.point)) showMap({
        point: result.location.point ?? saved.point, geometry: result.geometry,
        description: result.warning ? result.warning : precision[result.location.point?.role],
      });
    } catch { /* The saved identifiers remain available if the map service is unavailable. */ }
  }, (message) => {
    report("Lokalizacja jest zapisana, ale nie udało się wypełnić formularza. " + message);
    retry.offer(restore);
  });
  const start = () => {
    report("Wczytywanie słownika TERYT…");
    openForm().catch((error) => {
      if (signal.aborted) return;
      report(error.message);
      if (!updateId) retry.offer(start);
    });
  };
  start();
  return () => { cancel(); lifetime.abort(); unsubscribe(); unmountVerification(); map?.stop(); unmountLayers?.(); map?.remove(); };
}
