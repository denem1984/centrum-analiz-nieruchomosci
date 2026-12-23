import { asFiniteNumber, yearGroups } from "./records.js";

const DAY = 86_400_000;
const FIRST_DAY = "2000-01-01";
const count = new Intl.NumberFormat("pl-PL", { useGrouping: "always" });
// W tych miastach rejestr zapisuje transakcje pod kodami dzielnic, a pod kodem miasta nie ma nic.
const units = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => String(first + i));
const CITY_UNITS = new Map([
  ["146501", units(146502, 146519)], // Warszawa
  ["126101", units(126102, 126105)], // Kraków
  ["106101", units(106102, 106106)], // Łódź
]);
const day = (time) => new Date(time).toISOString().slice(0, 10);
const shift = (iso, days) => day(Date.parse(iso) + days * DAY);

function dateRange(records) {
  let oldest = "", newest = "";
  for (const { date } of records) {
    if (!date) continue;
    if (!oldest || date < oldest) oldest = date;
    if (date > newest) newest = date;
  }
  return { oldest, newest };
}

export function mergeStages(all) {
  const stages = new Map();
  for (const { stage, before, after, removed, note } of all.flat()) {
    const sum = stages.get(stage) ?? { stage, before: 0, after: 0, removed: 0, note };
    sum.before += Number(before) || 0;
    sum.after += Number(after) || 0;
    sum.removed += Number(removed) || 0;
    stages.set(stage, sum);
  }
  return [...stages.values()];
}

/*
 * Usługa RCN oddaje najwyżej 10 000 najnowszych transakcji na zapytanie. Starsze dobieramy kolejnymi
 * zapytaniami, po jednym naraz: następne kończy się na najstarszym dniu z poprzedniego. Ten dzień mógł
 * przyjść niepełny, dlatego bierzemy go w całości z następnej odpowiedzi.
 *
 * onPage dostaje każdą porcję. Błąd po pierwszej porcji nie kasuje pobranych danych.
 */
export async function collectRcn(request, query, onPage = () => {}) {
  const floor = query.get("date_from") ?? "";
  let from = floor, to = query.get("date_to") ?? "";
  const stages = [];
  const state = { first: null, total: 0, loaded: 0, progress: "", coveredFrom: floor, complete: false, gap: false, error: null, stages: [] };
  for (let done = false; !done;) {
    const params = new URLSearchParams(query);
    for (const [key, value] of [["date_from", from], ["date_to", to]]) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    let data;
    try {
      data = await request(params);
    } catch (error) {
      if (!state.first) throw error;
      state.error = error;
      break;
    }
    const diagnostics = data.diagnostics ?? {};
    const candidates = Number(diagnostics.kandydaci_przed_limitem) || data.records.length;
    let { records } = data, limited = diagnostics.wynik_ograniczony_limitem === true;
    if (!state.first) {
      state.first = data;
      state.total = candidates;
    } else if (diagnostics.used_teryt_gmina_fallback === true && state.first.diagnostics?.used_teryt_gmina_fallback !== true) {
      // Starszy okres nie ma transakcji z tej miejscowości, więc usługa podała całą gminę.
      records = [];
      limited = false;
    }
    const range = dateRange(records);
    if (limited && range.oldest < range.newest) {
      records = records.filter(({ date }) => date > range.oldest);
      to = range.oldest;
      state.coveredFrom = shift(to, 1);
    } else {
      const low = from || FIRST_DAY, high = to || day(Date.now());
      if (limited && low < high) {
        // Z tej odpowiedzi nie widać, gdzie się skończyła: zawęź okres o połowę.
        records = [];
        from = day(Math.floor((Date.parse(low) + Date.parse(high)) / 2 / DAY) * DAY + DAY);
      } else {
        state.gap ||= limited;
        state.coveredFrom = from;
        done = from === floor;
        if (!done) {
          to = shift(from, -1);
          from = floor;
          done = Boolean(floor) && to < floor;
          if (done) state.coveredFrom = floor;
        }
      }
    }
    stages.push(diagnostics.audit_stages ?? []);
    state.stages = mergeStages(stages);
    state.complete = done && !state.gap;
    const limit = Number(diagnostics.limit_lokalnej_bazy) || 0;
    state.loaded = done ? state.gap ? state.loaded : state.total
      : Math.max(state.loaded, from === floor ? Math.min(state.total, state.total - candidates + limit) : 0);
    state.progress = count.format(state.loaded) + " z " + count.format(state.total);
    onPage(records, state, done);
  }
  return state;
}

// Kilka obszarów składa się na jeden wynik, dopiero gdy przyjdą wszystkie.
export async function collectAreas(request, queries, onPage = () => {}) {
  if (queries.length === 1) return collectRcn(request, queries[0], onPage);
  const progress = (ready) => ready + " z " + queries.length + " dzielnic";
  const state = { first: null, total: 0, progress: "", coveredFrom: "9999-12-31", complete: false, error: null, stages: [], partial: true };
  let complete = true;
  for (const [index, query] of queries.entries()) {
    let area;
    try {
      area = await collectRcn(request, query, (records, { first }) => {
        state.first ??= first;
        state.progress = progress(index);
        onPage(records, state, false);
      });
    } catch (error) {
      if (!state.first) throw error;
      state.error = error;
      break;
    }
    state.total += area.total;
    state.stages = mergeStages([state.stages, area.stages]);
    complete &&= area.complete;
    state.error = area.error;
    if (area.error) break;
    state.progress = progress(index + 1);
  }
  state.complete = complete && !state.error;
  if (state.complete) state.coveredFrom = queries[0].get("date_from") ?? "";
  return state;
}

// Ta sama reguła, co w usłudze RCN, ale liczona dla wszystkich porcji razem i osobno dla każdego roku.
export function withoutOutliers(records) {
  const measured = records.filter(({ price_m2 }) => asFiniteNumber(price_m2) != null), extreme = new Set();
  for (const { members, base } of yearGroups(measured)) {
    const rates = base.map(({ price_m2 }) => asFiniteNumber(price_m2)).sort((a, b) => a - b);
    if (rates.length < 8) continue;
    const low = rates[Math.floor(rates.length / 4)], high = rates[Math.floor(rates.length * 3 / 4)];
    const margin = 1.5 * (high - low);
    for (const record of members) {
      const rate = asFiniteNumber(record.price_m2);
      if (rate < low - margin || rate > high + margin) extreme.add(record);
    }
  }
  return records.filter(record => !extreme.has(record));
}

// Filtry „Znajdź podobne” działają w aplikacji. Usługa zawsze ucinałaby powierzchnię do ±20%, a cenę/m² liczyłaby z innej podstawy.
const LOCAL_FILTERS = ["subject_area", "subject_value", "subject_area_filter_mode", "subject_area_min", "subject_area_max",
  "area_tolerance", "price_m2_min", "price_m2_max", "w_area", "w_location"];

// Usługa porównuje rynek dosłownie z kodem Rejestru, więc skrócona nazwa z listy nie znajduje niczego.
const MARKET_CODES = { pierwotny: "rynekPierwotny", wtorny: "rynekWtorny" };

// Zapytanie do usługi: skrajne ceny też odrzuca aplikacja.
export function serviceQueries(query) {
  const params = new URLSearchParams(query);
  params.set("exclude_outliers", "false");
  params.set("similar_mode", "false");
  for (const key of LOCAL_FILTERS) params.delete(key);
  const market = MARKET_CODES[params.get("market")];
  if (market) params.set("market", market);
  const districts = params.get("area_admin_level") === "gmina" && CITY_UNITS.get(params.get("gmina_teryt6"));
  if (!districts) return [params];
  if (params.get("layer") !== "lokale") {
    return districts.map(code => {
      const area = new URLSearchParams(params);
      area.set("gmina_teryt6", code);
      return area;
    });
  }
  // Lokale mają w adresie nazwę miasta, więc wystarcza jedno zapytanie o całe miasto.
  params.set("city", params.get("gmina"));
  params.set("teryt", districts[0]);
  for (const key of ["area_admin_level", "gmina", "powiat", "voivodeship", "gmina_teryt6"]) params.delete(key);
  return [params];
}
