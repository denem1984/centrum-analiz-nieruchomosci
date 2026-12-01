import { addDashboardIcon } from "../dashboard-icons.js";
import { CLIMATE_SCOPE, ENERGY_FIELDS, ENERGY_REGISTER, ENERGY_SCOPES, KLIMADA_PORTAL,
  climateRows, energyRows, propertyVerification } from "./property-verification.js";

export function mountVerification(container, store = propertyVerification) {
  const document = container.ownerDocument;
  function add(parent, tag, text = "") {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  function external(parent, text, url) {
    const link = add(parent, "a", text);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    addDashboardIcon(link, "external");
  }
  function button(parent, text, type = "button") {
    const control = add(parent, "button", text);
    control.type = type;
    control.className = "dashboard-action";
    return control;
  }
  function list(parent, values) {
    parent.replaceChildren();
    for (const value of values) add(parent, "li", value);
  }

  const card = add(container, "section");
  card.id = "start-verification";
  card.className = "dashboard-card property-verification";
  const title = add(card, "h3", "Weryfikacja nieruchomości");
  title.className = "dashboard-section-title";
  addDashboardIcon(title, "check");
  const empty = add(card, "p", "Ustal lokalizację, aby sprawdzić gminę.");
  const content = add(card, "div");
  add(content, "h4", "Ryzyko klimatyczne");
  const climateScope = add(content, "p", CLIMATE_SCOPE);
  const risk = add(content, "ul");
  risk.id = "start-climate-result";
  risk.setAttribute("aria-live", "polite");
  external(content, "Otwórz Klimadę 2.0", KLIMADA_PORTAL);
  const retry = button(content, "Ponów sprawdzenie");
  retry.addEventListener("click", () => { void store.retryClimate(); });

  const details = add(content, "details");
  details.id = "start-energy";
  const summary = add(details, "summary", "Świadectwo energetyczne");
  external(details, "Sprawdź świadectwo w rejestrze MRiT", ENERGY_REGISTER);
  const saved = add(details, "ul");
  saved.id = "start-energy-saved";
  const form = add(details, "form");
  form.id = "start-energy-form";
  const inputs = {};
  function field(parent, id, label, type, maxLength) {
    const control = add(add(parent, "label", label), type === "select" ? "select" : "input");
    control.id = "start-energy-" + id;
    if (type !== "select") control.type = type;
    if (maxLength) control.maxLength = maxLength;
    inputs[id] = control;
    return control;
  }
  const selector = field(form, "scope", "Zakres lub wynik weryfikacji", "select");
  for (const [id, label] of [["", "Wybierz"], ...Object.entries(ENERGY_SCOPES)]) {
    add(selector, "option", label).value = id;
  }
  const fields = add(form, "div");
  field(fields, "number", "Numer świadectwa", "text", 70);
  field(fields, "address", "Adres ze świadectwa", "text", 180);
  const unit = field(fields, "unitNumber", "Numer lokalu", "text", 24);
  const dates = add(fields, "div");
  dates.className = "property-verification-fields";
  field(dates, "issued", "Wystawiono", "date");
  field(dates, "validUntil", "Ważne do", "date");
  const indicators = add(fields, "div");
  indicators.className = "property-verification-fields";
  for (const { id, label, unit } of ENERGY_FIELDS) {
    field(indicators, id, label + " · " + unit, "text", 20).inputMode = "decimal";
  }
  const actions = add(form, "div");
  actions.className = "property-verification-actions";
  const save = button(actions, "Zapisz w raporcie", "submit");
  const clear = button(actions, "Usuń zapis");
  const feedback = add(form, "p");
  feedback.setAttribute("role", "status");
  function showFields() {
    fields.hidden = selector.value !== "building" && selector.value !== "unit";
    unit.parentElement.hidden = selector.value !== "unit";
    save.disabled = !selector.value;
  }
  selector.addEventListener("change", showFields);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      store.saveEnergy(Object.fromEntries(Object.entries(inputs).map(([id, input]) => [id, input.value])));
      feedback.textContent = "Zapisano do raportu tej lokalizacji w bieżącej karcie.";
    } catch (error) {
      feedback.textContent = error.message;
    }
  });
  clear.addEventListener("click", () => {
    store.clearEnergy();
    feedback.textContent = "Usunięto zapis z raportu.";
  });
  let lastLocation, lastEnergy;
  function render(location, state) {
    empty.hidden = Boolean(location);
    content.hidden = !location;
    if (!location) return;
    const { climate, energy, demo } = state;
    climateScope.textContent = CLIMATE_SCOPE + (demo ? " · dane przykładowe" : "");
    risk.dataset.state = climate?.state ?? "loading";
    list(risk, climateRows(climate));
    retry.hidden = climate?.state !== "review" && !climate?.hazards?.some(({ level }) => level === null);
    if (lastLocation === location && lastEnergy === energy) return;
    const selected = location.place && location.street?.number
      ? location.place.name + ", " + location.street.name + " " + location.street.number : "";
    const data = { address: selected, ...energy, ...energy?.values };
    for (const [id, input] of Object.entries(inputs)) {
      const value = data[id];
      input.value = typeof value === "number" ? String(value).replace(".", ",") : value ?? "";
    }
    const recorded = energyRows(energy);
    list(saved, energy?.values ? [recorded[0], recorded[2]] : [recorded[0]]);
    summary.textContent = "Świadectwo energetyczne" + (energy ? " · zapisano" : "");
    clear.hidden = !energy;
    feedback.textContent = "";
    if (lastLocation !== location) details.open = false;
    showFields();
    lastLocation = location;
    lastEnergy = energy;
  }
  const unsubscribe = store.subscribe(render);
  const { location, state } = store.get();
  render(location, state);
  return unsubscribe;
}
