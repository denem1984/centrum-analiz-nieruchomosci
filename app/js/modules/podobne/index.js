import { loadLeaflet } from "../dzialki/leaflet-loader.js";
import { locationNotice, sharedSubject } from "../../location/shared.js";
import { combinedReport, reportNumber } from "../../location/combined-report.js";
import { locationMapView } from "../../location/map-view.js";
import { loadPlanningProjection } from "../dzialki/planning-projection.js";
import { createSimilarClient, matchesAddress, orderCandidates } from "./client.js";
import { demoFields, demoSimilarFetch } from "./demo.js";
import { createSimilarMap, distanceLabel } from "./map.js";
import { propertyView, similarView } from "./view.js";
import { similarQueue } from "../../location/similar-queue.js";
import { createStartClient } from "../../location/start-client.js";
import { loadXlsx } from "../oferty/export.js";
import { amronTitle, locateAll, locateAmron, parseAmron } from "./amron.js";

const overlays = ["lines", "labels", "price", "date"];
const AMRON_PAUSE_S = 15;
const unitPrompt = { county: "Wybierz powiat", commune: "Wybierz gminę", region: "Wybierz obręb" };

function mountSimilar(container, context) {
  const document = container.ownerDocument ?? globalThis.document;
  const root = document.createElement("section");
  root.dataset.podobne = "";
  root.className = "similar";
  root.innerHTML = similarView;
  container.append(root);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);
  if (!part("subject")) return () => root.remove();

  const window = document.defaultView ?? globalThis.window;
  const lifetime = new AbortController();
  const demo = context.podobneDemo === true;
  const client = createSimilarClient({
    signal: lifetime.signal,
    project: () => loadPlanningProjection(document, window, { inverse: true }),
    ...(demo ? { fetchImpl: demoSimilarFetch } : {}),
  });
  const editors = [];
  let map;
  let nextId = 0;
  let base = "osm";
  let fitPending = false;
  let examplePending = false;
  let comparisonLocated = false;

  if (context.localPreview) {
    const link = part("previewLink");
    link.href = demo ? "./#/podobne" : "./?podobne=demo#/podobne";
    link.textContent = demo ? "Przejdź do danych rzeczywistych" : "Wypróbuj dane przykładowe";
    link.hidden = false;
  }
  part("demo").hidden = !demo;
  part("credit").hidden = demo;
  const initialView = context.sharedSearch ? locationMapView(context.location?.point) : null;

  function draw() {
    const subject = editors[0]?.location;
    const distances = [];
    const values = editors.map((editor, index) => {
      editor.index = index;
      const { id, location, field } = editor;
      if (index > 0) {
        field("title").textContent = "Nieruchomość " + index;
        field("remove").setAttribute("aria-label", "Usuń nieruchomość " + index);
        const meters = subject && location && map ? map.distance(subject.point, location.point) : null;
        field("distance").textContent = "Odległość: " + distanceLabel(meters);
        if (Number.isFinite(meters)) distances.push(meters);
      }
      return { index, id, location, price: field("price")?.value ?? "", date: field("date")?.value ?? "" };
    });
    part("fit").disabled = !map || !values.some(({ location }) => location);
    map?.render(values, Object.fromEntries(overlays.map((key) => [key, part(key).checked])));
    if (comparisonLocated && subject && map && !examplePending) {
      const facts = [
        ["Nieruchomość analizowana", subject.title],
        ["Zlokalizowane nieruchomości porównawcze", reportNumber(distances.length)],
      ];
      if (distances.length) {
        const min = distances.reduce((left, right) => Math.min(left, right));
        const max = distances.reduce((left, right) => Math.max(left, right));
        facts.push(["Najbliższa w linii prostej", distanceLabel(min)], ["Najdalsza w linii prostej", distanceLabel(max)]);
      }
      combinedReport.save(context.location, "podobne", {
        state: distances.length ? "ready" : "empty",
        source: demo ? "Położenia przykładowe" : "Punkty GUGiK i dane wprowadzone w Podobnych",
        facts,
      });
    }
  }

  function fit() {
    fitPending = !map;
    map?.fit();
  }

  function focusEditor(id) {
    const editor = editors.find((item) => item.id === id);
    if (!editor) return;
    editor.card.focus({ preventScroll: true });
    const panel = part("panel");
    if (panel.scrollHeight > panel.clientHeight) {
      panel.scrollTop += editor.card.getBoundingClientRect().top - panel.getBoundingClientRect().top - 10;
    } else {
      editor.card.scrollIntoView({ block: "nearest" });
    }
  }

  function setStatus(editor, message, error = false) {
    const status = editor.field("status");
    status.textContent = message;
    status.classList.toggle("similar-error", error);
  }

  function resetLocation(editor) {
    editor.request?.abort();
    editor.request = null;
    editor.location = null;
    editor.field("locate").disabled = false;
    const candidates = editor.field("candidates");
    candidates.replaceChildren();
    candidates.hidden = true;
    map?.clearPositions(editor.id);
    setStatus(editor, "");
    draw();
  }

  function optionsFor(select, name, choices = [], message = unitPrompt[name]) {
    const prompt = document.createElement("option");
    prompt.textContent = message;
    prompt.value = "";
    select.replaceChildren(prompt, ...choices.map(({ code, name: label }) => {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = name === "region" ? code.split(".")[1] + " · " + label : label + " (" + code + ")";
      return option;
    }));
    select.value = "";
    select.disabled = choices.length === 0;
  }

  async function loadUnits(editor, unit) {
    const { field } = editor;
    const pending = { unit };
    editor.units = pending;
    const select = field(unit);
    field("retry").hidden = true;
    optionsFor(select, unit, [], "Ładowanie…");
    const selectedCounty = field("county").value;
    const selectedCommune = field("commune").value;
    try {
      const rows = await (unit === "county" ? client.counties()
        : unit === "commune" ? client.communes(selectedCounty)
          : client.regions(selectedCommune));
      if (lifetime.signal.aborted || editor.units !== pending) return false;
      optionsFor(select, unit, rows, rows.length ? unitPrompt[unit] : "Brak pozycji");
      if (unit === "region") editor.regionNames = new Map(rows.map(({ code, name }) => [code, name]));
      return rows.length > 0;
    } catch (error) {
      if (lifetime.signal.aborted || editor.units !== pending) return false;
      optionsFor(select, unit, [], "Lista niedostępna");
      editor.retryUnit = unit;
      field("retry").hidden = false;
      setStatus(editor, error.name === "TimeoutError" ? "Lista nie odpowiedziała. Spróbuj ponownie." : error.message, true);
      return false;
    } finally {
      if (editor.units === pending) editor.units = null;
    }
  }

  function chooseLocation(editor, location, fitMap = true) {
    const candidates = editor.field("candidates");
    candidates.replaceChildren();
    candidates.hidden = true;
    editor.location = location;
    if (editor !== editors[0]) comparisonLocated = true;
    setStatus(editor, [location.title, location.detail].filter(Boolean).join(" · "));
    draw();
    if (fitMap && !examplePending) fit();
  }

  async function locate(editor) {
    const { field } = editor;
    resetLocation(editor);
    const request = new AbortController();
    editor.request = request;
    field("locate").disabled = true;
    setStatus(editor, "Ustalanie położenia…");
    try {
      if (field("type").value === "parcel") {
        const region = field("region").value;
        const result = await client.parcel(region, field("number").value, editor.regionNames?.get(region), request.signal);
        if (!lifetime.signal.aborted && editor.request === request) chooseLocation(editor, result);
        return;
      }
      const typed = field("address").value;
      const rows = await client.address(typed, request.signal);
      if (lifetime.signal.aborted || editor.request !== request) return;
      const exact = rows.some(row => matchesAddress(typed, row));
      if (rows.length === 1 && exact) {
        chooseLocation(editor, rows[0]);
      } else {
        const list = field("candidates");
        const start = editor !== editors[0] && map ? editors[0].location?.point : null;
        for (const { location: row, meters } of orderCandidates(rows, start && (point => map.distance(start, point)))) {
          const item = document.createElement("li");
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = [row.title, row.detail, meters !== null && distanceLabel(meters)].filter(Boolean).join(" · ");
          button.addEventListener("click", () => chooseLocation(editor, row));
          item.append(button);
          list.append(item);
        }
        list.hidden = false;
        setStatus(editor, exact ? "Wybierz właściwy adres." : "Nie znaleziono tego adresu. Możesz wybrać podobny.");
      }
    } catch (error) {
      if (lifetime.signal.aborted || editor.request !== request) return;
      setStatus(editor, error.name === "TimeoutError" ? "Usługa nie odpowiedziała. Spróbuj ponownie." : error.message, true);
    } finally {
      if (editor.request === request) {
        editor.request = null;
        field("locate").disabled = false;
      }
    }
  }

  function setMode(editor, mode) {
    const { field } = editor;
    editor.units = null;
    field("retry").hidden = true;
    field("type").value = mode;
    field("addressFields").hidden = mode === "parcel";
    field("parcelFields").hidden = mode !== "parcel";
    resetLocation(editor);
    if (mode !== "parcel") return Promise.resolve();
    optionsFor(field("commune"), "commune");
    optionsFor(field("region"), "region");
    return loadUnits(editor, "county");
  }

  function makeEditor(main) {
    const id = "property-" + nextId++;
    const card = document.createElement("article");
    card.className = "similar-item" + (main ? " similar-subject" : "");
    card.tabIndex = -1;
    card.dataset.property = id;
    card.innerHTML = propertyView(id, main);
    const field = (name) => card.querySelector(`[data-field="${name}"]`);
    const editor = { id, card, field, location: null };
    editors.push(editor);
    part(main ? "subject" : "comparisons").append(card);

    field("form").addEventListener("submit", (event) => { event.preventDefault(); void locate(editor); });
    field("type").addEventListener("change", () => void setMode(editor, field("type").value));
    field("address").addEventListener("input", () => resetLocation(editor));
    field("number").addEventListener("input", () => resetLocation(editor));
    field("region").addEventListener("change", () => resetLocation(editor));
    field("county").addEventListener("change", () => {
      resetLocation(editor);
      editor.units = null;
      field("retry").hidden = true;
      optionsFor(field("commune"), "commune");
      optionsFor(field("region"), "region");
      if (field("county").value) void loadUnits(editor, "commune");
    });
    field("commune").addEventListener("change", () => {
      resetLocation(editor);
      editor.units = null;
      field("retry").hidden = true;
      optionsFor(field("region"), "region");
      if (field("commune").value) void loadUnits(editor, "region");
    });
    field("retry").addEventListener("click", () => {
      setStatus(editor, "");
      void loadUnits(editor, editor.retryUnit);
    });
    if (!main) {
      field("price").addEventListener("input", draw);
      field("date").addEventListener("change", draw);
      field("remove").addEventListener("click", () => {
        resetLocation(editor);
        editor.units = null;
        if (editor.queueKey) similarQueue.release(editor.queueKey);
        editors.splice(editors.indexOf(editor), 1);
        card.remove();
        draw();
        part("add").focus({ preventScroll: true });
      });
    }
    return editor;
  }

  const isBlank = ({ location, request, field }) => !location && !request
    && !["address", "number", "price", "date"].some(name => field(name).value.trim());

  function fillEditor({ title, price, date }) {
    const editor = editors.slice(1).find(isBlank) ?? makeEditor(false);
    editor.field("address").value = title;
    editor.field("price").value = price;
    editor.field("date").value = date;
    return editor;
  }

  function receive() {
    const items = similarQueue.take();
    for (const { key, point, title, detail, price, date } of items) {
      const editor = fillEditor({ title, price, date });
      editor.queueKey = key;
      chooseLocation(editor, { point, title, detail }, false);
    }
    if (items.length) fit();
  }

  let addressClient;
  async function loadAmron(file) {
    const status = message => { part("amronStatus").textContent = message; };
    const controls = ["amronType", "amronLoad"].map(part);
    controls.forEach(control => { control.disabled = true; });
    status("Wczytywanie…");
    try {
      const [xlsx, data] = await Promise.all([loadXlsx(document), file.arrayBuffer()]);
      const known = new Map(editors.map(editor => [editor.amronKey, editor]));
      // Ten sam plik wczytany ponownie dokłada tylko nowe pozycje i te, przy których usługa nie odpowiedziała.
      const unanswered = ({ key }) => known.get(key).amronFailed && !known.get(key).location && !known.get(key).request;
      const rows = parseAmron(xlsx, data, part("amronType").value).filter(row => !known.has(row.key) || unanswered(row));
      if (lifetime.signal.aborted) return;
      addressClient ??= createStartClient({
        signal: lifetime.signal, project: () => loadPlanningProjection(document, window, { inverse: true }),
      });
      const waiting = rows.map(row => {
        const editor = known.get(row.key) ?? fillEditor({ ...row, title: amronTitle(row) });
        editor.amronKey = row.key;
        editor.amronFailed = false;
        editor.request = new AbortController();
        setStatus(editor, "Ustalanie położenia…");
        return { row, editor, request: editor.request };
      });
      for (const key of overlays) part(key).checked = true;
      let done = 0, missing = 0, failed = 0;
      const progress = () => status("Położenie: " + (done += 1) + " z " + rows.length);
      // Pozycja poprawiona ręcznie w trakcie wczytywania zostaje taka, jak ją zmieniono.
      const current = ({ editor, request }) => editor.request === request;
      await locateAll(waiting, async item => {
        if (!current(item)) return null;
        try { return await locateAmron(addressClient, item.row, item.request.signal); }
        catch (error) {
          if (!current(item)) return null;
          throw error;
        }
      }, {
        signal: lifetime.signal,
        onFound(item, location) {
          if (location && current(item)) {
            item.editor.request = null;
            item.editor.field("address").value = location.title;
            chooseLocation(item.editor, location, false);
          }
          progress();
        },
        onMissing(item, error) {
          if (current(item)) {
            item.editor.request = null;
            item.editor.amronFailed = !error;
            if (error) missing += 1;
            else failed += 1;
            setStatus(item.editor, error?.message ?? "Usługa nie odpowiedziała. Kliknij „Lokalizuj”.", true);
          }
          progress();
        },
        onWait: count => status("Usługa adresowa nie odpowiada. Ponowię za " + AMRON_PAUSE_S + " s, pozostało: " + count + "."),
        pause: () => new Promise(resolve => {
          const timer = setTimeout(resolve, AMRON_PAUSE_S * 1000);
          lifetime.signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
        }),
      });
      if (lifetime.signal.aborted) return;
      draw();
      fit();
      status(!rows.length ? "Te nieruchomości są już na liście." : "Wczytano: " + rows.length + (missing + failed ? " · bez położenia: " + (missing + failed) : "")
        + (failed ? ". Usługa adresowa nie odpowiedziała. Aby uzupełnić braki, wczytaj ten sam plik jeszcze raz." : ""));
    } catch (error) {
      if (!lifetime.signal.aborted) status(error.message);
    } finally {
      controls.forEach(control => { control.disabled = false; });
    }
  }

  const subjectEditor = makeEditor(true);
  if (context.sharedSearch) {
    subjectEditor.card.append(subjectEditor.field("status"));
    subjectEditor.field("form").hidden = true;
    const subject = sharedSubject(context.location);
    part("subject").append(locationNotice(document, context, subject
      ? "Nieruchomość analizowana ze Startu."
      : "Nieruchomość analizowana wymaga działki lub adresu z punktem na mapie."));
    if (subject) chooseLocation(subjectEditor, subject, false);
  }
  for (let index = 0; index < 3; index += 1) makeEditor(false);
  draw();
  const stopReceiving = similarQueue.subscribe(receive);
  receive();
  part("add").addEventListener("click", () => {
    const editor = makeEditor(false);
    draw();
    focusEditor(editor.id);
  });
  part("amron").hidden = demo;
  part("amronType").addEventListener("change", () => { part("amronLoad").disabled = !part("amronType").value; });
  part("amronLoad").addEventListener("click", () => part("amronFile").click());
  part("amronFile").addEventListener("change", () => {
    const [file] = part("amronFile").files;
    if (file) void loadAmron(file);
    part("amronFile").value = "";
  });
  for (const key of overlays) part(key).addEventListener("change", draw);
  part("fit").addEventListener("click", fit);
  if (demo) {
    part("demoBases").hidden = false;
    const bases = { street: "osm", satellite: "esri" };
    for (const [key, id] of Object.entries(bases)) part(key).addEventListener("click", () => {
      base = id;
      for (const button of Object.keys(bases)) part(button).setAttribute("aria-pressed", String(button === key));
      map?.selectDemoBase(base);
    });
  }
  if (demo) part("example").addEventListener("click", async () => {
    part("example").disabled = true;
    part("panel").inert = true;
    examplePending = true;
    for (const editor of editors) {
      if (context.sharedSearch && editor === editors[0]) continue;
      resetLocation(editor);
      editor.units = null;
      if (editor !== editors[0]) editor.card.remove();
    }
    editors.splice(1);
    for (let index = 1; index < demoFields.length; index += 1) makeEditor(false);
    for (const key of overlays) part(key).checked = true;
    try {
      await Promise.all(demoFields.map(async (data, index) => {
        if (index === 0 && context.sharedSearch) return;
        const editor = editors[index];
        const { field } = editor;
        await setMode(editor, data.type ?? "address");
        if (data.type === "parcel") {
          field("county").value = data.county;
          await loadUnits(editor, "commune");
          field("commune").value = data.commune;
          await loadUnits(editor, "region");
          field("region").value = data.region;
          const sameParcel = context.location?.parcel?.id === data.region + "." + data.number;
          field("number").value = sameParcel ? "8/1" : data.number;
        } else {
          field("address").value = data.address;
        }
        if (index > 0) {
          field("price").value = data.price;
          field("date").value = data.date;
        }
        if (!lifetime.signal.aborted) await locate(editor);
      }));
      if (!lifetime.signal.aborted) fit();
    } finally {
      examplePending = false;
      part("panel").inert = false;
      part("example").disabled = false;
      if (!lifetime.signal.aborted) draw();
    }
  });

  const mapStatus = (message) => {
    part("mapStatus").textContent = message;
    part("mapStatus").hidden = !message;
  };
  const openMap = () => void loadLeaflet({ document, window }).then((L) => {
    if (lifetime.signal.aborted) return;
    map = createSimilarMap(L, part("map"), {
      demo, initialView, onPick: focusEditor, onTileStatus: mapStatus, mapLayers: part("mapLayers"),
    });
    if (demo) map.selectDemoBase(base);
    mapStatus("");
    draw();
    if (fitPending) fit();
  }).catch((error) => {
    if (lifetime.signal.aborted) return;
    mapStatus(error.message + " ");
    if (map) return;
    const again = document.createElement("button");
    again.type = "button";
    again.className = "dashboard-action";
    again.textContent = "Spróbuj ponownie";
    again.addEventListener("click", () => {
      mapStatus("Ładowanie mapy…");
      openMap();
    }, { once: true });
    part("mapStatus").append(again);
  });
  openMap();

  return () => {
    stopReceiving();
    lifetime.abort();
    map?.destroy();
    root.remove();
  };
}

export const similarModule = Object.freeze({
  id: "podobne", label: "Rozkład nieruchomości podobnych", backend: "Podobne",
  description: "Mapa nieruchomości porównawczych i odległości.", mount: mountSimilar,
});
