import { fullAddress } from "./shared.js";
import { encodeContext } from "../context.js";
import { changedMunicipalityType } from "./klimada-teryt.js";

export const KLIMADA_PORTAL = "https://ryzyko.ios.gov.pl/";
export const ENERGY_REGISTER = "https://rejestrcheb.mrit.gov.pl/wykaz-swiadectw-charakterystyki-energetycznej-budynkow";
export const CLIMATE_SCOPE = "Gospodarka wodna · RCP 8.5 · 2041–2050";
export const CLIMATE_HAZARDS = Object.freeze([
  { id: "flood", label: "Powodzie" },
  { id: "flooding", label: "Podtopienia" },
]);
export const ENERGY_FIELDS = Object.freeze([
  { id: "eu", label: "EU", unit: "kWh/(m²·rok)" },
  { id: "ek", label: "EK", unit: "kWh/(m²·rok)" },
  { id: "ep", label: "EP", unit: "kWh/(m²·rok)" },
  { id: "oze", label: "Udział OZE", unit: "%" },
  { id: "co2", label: "Emisja CO₂", unit: "t CO₂/(m²·rok)" },
]);
export const ENERGY_SCOPES = Object.freeze({
  building: "Budynek",
  unit: "Lokal",
  unconfirmed: "Brak potwierdzonego świadectwa",
  vacant: "Nie dotyczy – grunt niezabudowany",
});
export const MAX_UNIT_NUMBER_LENGTH = 24;
const dateInWarsaw = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
const displayDate = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium", timeZone: "Europe/Warsaw" });
const displayNumber = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 10 });
const today = () => dateInWarsaw.format(new Date());
const dateLabel = (iso) => displayDate.format(new Date(iso + "T12:00:00Z"));

export function climateUrl(hazard) {
  return KLIMADA_PORTAL + "v1/point/water/" + hazard + "/risk/rcp85/2041";
}

function readClimateSeries({ info, data }, hazard) {
  if (info?.sector_id !== "water" || info.area_type !== "gmina" || info.danger_id !== hazard
    || info.scenario !== "rcp85" || info.decade !== "2041-2050" || info.variable !== "risk"
    || !Array.isArray(data)) throw new Error("Niezgodne dane Klimada.");
  const rows = new Map();
  for (const { area, value } of data.filter(Boolean)) {
    if (typeof area !== "string" || !/^\d{6}[123]$/.test(area)) continue;
    const level = Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
    rows.set(area, rows.has(area) ? null : level);
  }
  return rows;
}

export function createClimateClient({ fetchImpl = (...args) => globalThis.fetch(...args), time = Date.now } = {}) {
  const cache = new Map();
  const pending = new Map();
  async function load({ id }) {
    const hit = cache.get(id);
    if (hit && time() - hit.at < 15 * 60 * 1000) return hit.rows;
    if (pending.has(id)) return pending.get(id);
    const request = (async () => {
      const response = await fetchImpl(climateUrl(id), {
        signal: AbortSignal.timeout(9500), credentials: "omit", referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error("Klimada: HTTP " + response.status);
      const rows = readClimateSeries(await response.json(), id);
      cache.set(id, { rows, at: time() });
      return rows;
    })();
    pending.set(id, request);
    try { return await request; }
    finally { pending.delete(id); }
  }
  return { read: () => Promise.allSettled(CLIMATE_HAZARDS.map(load)) };
}

export function climateForMunicipality(location, series, checkedOn = today()) {
  const gmina = location.canonicalGmina ?? location.gmina;
  const legacy = changedMunicipalityType.has(gmina.terc7) ? gmina.terc7.slice(0, 6) + "2" : null;
  const hazards = CLIMATE_HAZARDS.map(({ id, label }, index) => {
    const source = series[index];
    if (source?.status !== "fulfilled") return { id, label, level: null, reason: "Usługa niedostępna" };
    const rows = source.value;
    const code = rows.has(gmina.terc7) || !legacy ? gmina.terc7 : legacy;
    const level = rows.get(code) ?? null;
    return { id, label, level, ...(level === null ? { reason: "Brak wyniku dla gminy" } : { code }) };
  });
  return { gmina, hazards, checkedOn };
}

export function climateRows(climate, { includeReasons = true } = {}) {
  if (!climate) return ["Pobieranie danych Klimada…"];
  const { gmina, hazards, checkedOn } = climate;
  return [
    gmina.name + " · TERYT " + gmina.terc7,
    ...hazards.map(hazard => hazard.label + " · " + climateValue(hazard, gmina, includeReasons)),
    "Odczyt " + dateLabel(checkedOn) + " · ocena na poziomie gminy",
  ];
}

function climateValue({ code, level, reason }, gmina, includeReasons) {
  return (level === null ? (includeReasons ? reason : "Brak danych") : level + "/5")
    + (code && code !== gmina.terc7 ? " · historyczny TERYT " + code : "");
}

function isoDate(raw) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const value = new Date(raw + "T12:00:00Z");
  return !Number.isNaN(+value) && value.toISOString().slice(0, 10) === raw;
}

export function buildingAddress(location) {
  return location?.place && (location.street ?? location.place).number ? fullAddress(location) : "";
}

function tidyText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function parseEnergy(raw, checkedOn = today()) {
  const scope = raw.scope;
  if (!Object.hasOwn(ENERGY_SCOPES, scope)) throw new Error("Wybierz wynik weryfikacji świadectwa.");
  if (scope === "vacant" || scope === "unconfirmed") return { scope, checkedOn };
  const tidy = (id) => tidyText(raw[id]);
  const number = tidy("number"), address = tidy("address"), unitNumber = tidy("unitNumber");
  const issued = tidy("issued"), validUntil = tidy("validUntil");
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{1,69}$/u.test(number)) throw new Error("Podaj numer świadectwa zgodny z rejestrem.");
  if (!address || address.length > 180) throw new Error("Podaj adres ze świadectwa.");
  if (scope === "unit" && (!unitNumber || unitNumber.length > MAX_UNIT_NUMBER_LENGTH)) throw new Error("Podaj numer lokalu ze świadectwa.");
  if (!isoDate(issued) || !isoDate(validUntil) || issued > checkedOn || issued > validUntil) {
    throw new Error("Sprawdź datę wystawienia i termin ważności świadectwa.");
  }
  const values = {};
  for (const { id, label } of ENERGY_FIELDS) {
    const value = tidy(id);
    if (!value) continue;
    const numeric = /^(?:\d{1,8})(?:[,.]\d{1,10})?$/.test(value) ? Number(value.replace(",", ".")) : NaN;
    if (!Number.isFinite(numeric) || (id === "oze" && numeric > 100)) throw new Error("Sprawdź wartość pola „" + label + "”.");
    values[id] = numeric;
  }
  if (!Object.keys(values).length) throw new Error("Wpisz co najmniej jeden potwierdzony wskaźnik.");
  return { scope, number, address, ...(scope === "unit" && { unitNumber }), issued, validUntil, values, checkedOn };
}

export function energyRows(energy) {
  if (!energy) return ["Świadectwo energetyczne · nie sprawdzono"];
  const checked = "Weryfikacja " + dateLabel(energy.checkedOn);
  if (!energy.values) return ["Świadectwo energetyczne · " + ENERGY_SCOPES[energy.scope], checked];
  const { address, unitNumber, issued, validUntil, values } = energy;
  const indicators = ENERGY_FIELDS.map(({ id, label, unit }) =>
    label + " " + (Object.hasOwn(values, id) ? displayNumber.format(values[id]) + " " + unit : "brak danych"));
  return [
    "Świadectwo energetyczne · " + ENERGY_SCOPES[energy.scope] + " · " + energy.number,
    address + (unitNumber ? " · lokal " + unitNumber : ""),
    "Wystawiono " + dateLabel(issued) + " · ważne do " + dateLabel(validUntil),
    indicators.slice(0, 3).join(" · "),
    indicators.slice(3).join(" · "),
    checked + " · dane wpisane po sprawdzeniu wykazu MRiT",
  ];
}

export function verificationReport({ climate, energy, demo = false }) {
  const complete = climate?.hazards?.every(({ level }) => level !== null)
    && Boolean(energy && (energy.scope === "vacant" || Object.keys(energy.values ?? {}).length === ENERGY_FIELDS.length));
  const climateDetails = climateRows(climate);
  return {
    state: complete ? "ready" : "partial",
    source: demo ? "Klimada 2.0 – dane przykładowe" : "Klimada 2.0 (IOŚ-PIB) i wykaz świadectw MRiT",
    facts: climate ? [
      ["Ryzyko klimatyczne", CLIMATE_SCOPE],
      ["Gmina", climateDetails[0]],
      ...climate.hazards.map(hazard => [hazard.label, climateValue(hazard, climate.gmina, false)]),
    ] : [["Ryzyko klimatyczne", CLIMATE_SCOPE]],
    rows: [...(climate ? [climateDetails.at(-1)] : []), ...energyRows(energy)],
    notices: climate ? climateDetails.slice(1, -1).filter((_, index) => climate.hazards[index].level === null) : climateDetails,
  };
}

// Po odmowie Klimady ponawiamy po minucie, najwyżej dwa razy dla lokalizacji.
const CLIMATE_RETRY_MS = 60_000, CLIMATE_RETRIES = 2;
const afterDelay = (callback, delay) => { setTimeout(callback, delay).unref?.(); };

export function createPropertyVerification({ client = createClimateClient(), later = afterDelay } = {}) {
  let key = null;
  let current = null;
  let state = null;
  let revision = 0;
  const listeners = new Set();
  function update(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(current, state);
  }
  async function checkClimate(retries = 0) {
    if (!current) return;
    const request = ++revision;
    const location = current;
    const demo = state.demo;
    if (!retries) update({ climate: null });
    const series = demo ? [1, 2].map((level) => ({
      status: "fulfilled", value: new Map([["2862011", level]]),
    })) : await client.read();
    if (request !== revision) return;
    update({ climate: climateForMunicipality(location, series) });
    if (retries < CLIMATE_RETRIES && series.some(({ status }) => status === "rejected")) {
      later(() => { if (request === revision) void checkClimate(retries + 1); }, CLIMATE_RETRY_MS);
    }
  }
  return {
    useLocation(location, demo = false) {
      const next = location?.version === "2" ? encodeContext(location).encoded : null;
      if (next === key) return;
      revision += 1;
      key = next;
      current = next ? location : null;
      state = current ? { climate: null, energy: null, demo, unitNumber: "" } : null;
      if (current) void checkClimate();
      else for (const listener of listeners) listener(null, null);
    },
    retryClimate: () => checkClimate(),
    setUnitNumber(value) {
      if (current?.kind !== "adres" || !buildingAddress(current)) return;
      const unitNumber = tidyText(value).slice(0, MAX_UNIT_NUMBER_LENGTH);
      if (state.unitNumber !== unitNumber) update({ unitNumber });
    },
    saveEnergy(raw) {
      if (!current) return;
      const energy = parseEnergy(raw);
      update({ energy });
    },
    clearEnergy() {
      if (current) update({ energy: null });
    },
    get: () => ({ location: current, state }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const propertyVerification = createPropertyVerification();
