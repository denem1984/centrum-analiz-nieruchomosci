import test from "node:test";
import assert from "node:assert/strict";
import { collectAreas, collectRcn, serviceQueries, withoutOutliers } from "../app/js/modules/rcn/collect.js";

// Atrapa usługi: najnowsze transakcje z okresu, nie więcej niż limit.
function service(rows, limit, { keep = () => true } = {}) {
  const calls = [];
  const request = async (query) => {
    const from = query.get("date_from") ?? "", to = query.get("date_to") ?? "9999";
    calls.push([from, to]);
    assert.ok(calls.length < 200, "Pobieranie się zapętliło");
    const found = rows.filter(row => row.date >= from && row.date <= to).sort((a, b) => b.date < a.date ? -1 : b.date > a.date ? 1 : 0);
    return {
      records: found.slice(0, limit).filter(keep).map(row => ({ ...row })),
      diagnostics: { kandydaci_przed_limitem: found.length, limit_lokalnej_bazy: limit, wynik_ograniczony_limitem: found.length > limit,
        audit_stages: [{ stage: "Rynek", before: 3, after: 2, removed: 1 }] },
    };
  };
  return { request, calls };
}

const iso = (n) => new Date(Date.UTC(2021, 0, 1 + n)).toISOString().slice(0, 10);
const query = (extra = {}) => new URLSearchParams({ city: "Testowo", date_from: "2021-01-01", date_to: "2021-12-31", ...extra });
async function collect(request, params) {
  let records = [], pages = 0;
  const progress = [];
  const state = await collectRcn(request, params, (page, now) => { records = records.concat(page); pages++; progress.push(now.loaded); });
  return { state, records, pages, progress };
}
const ids = (records) => records.map(({ id }) => id).sort((a, b) => a - b);

test("komplet transakcji składa się z kolejnych okresów bez braków i powtórzeń", async () => {
  // Po trzy transakcje dziennie: limit zawsze przecina jakiś dzień.
  const rows = Array.from({ length: 600 }, (_, id) => ({ id, date: iso(Math.floor(id / 3)) }));
  const { request, calls } = service(rows, 100);
  const { state, records, progress } = await collect(request, query());
  assert.deepEqual(ids(records), rows.map(({ id }) => id));
  assert.equal(state.complete, true);
  assert.equal(state.total, 600);
  assert.equal(state.coveredFrom, "2021-01-01");
  assert.ok(calls.length <= 8, "zapytań: " + calls.length);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  assert.equal(progress.at(-1), 600);
  assert.equal(state.stages[0].before, 3 * calls.length);
});

test("mały wynik wymaga jednego zapytania, a brak dat go nie zmienia", async () => {
  const rows = [{ id: 0, date: "2021-02-01" }, { id: 1, date: "2021-03-01" }];
  const { request, calls } = service(rows, 100);
  const { state, records } = await collect(request, new URLSearchParams({ city: "Testowo" }));
  assert.equal(calls.length, 1);
  assert.equal(records.length, 2);
  assert.equal(state.complete, true);
});

test("pusta porcja po filtrach usługi nie przerywa dobierania", async () => {
  const rows = Array.from({ length: 300 }, (_, id) => ({ id, date: iso(id) }));
  const { request } = service(rows, 50, { keep: ({ id }) => id < 20 });
  const { state, records } = await collect(request, query());
  assert.deepEqual(ids(records), Array.from({ length: 20 }, (_, id) => id));
  assert.equal(state.complete, true);
});

test("dzień większy od limitu jest zgłoszony jako niepełny, a reszta okresu pobrana", async () => {
  const rows = [
    ...Array.from({ length: 30 }, (_, id) => ({ id, date: "2021-06-01" })),
    { id: 30, date: "2021-05-01" }, { id: 31, date: "2021-07-01" },
  ];
  const { request } = service(rows, 10);
  const { state, records } = await collect(request, query());
  assert.equal(state.complete, false);
  assert.ok(records.some(({ id }) => id === 30) && records.some(({ id }) => id === 31));
  assert.equal(new Set(ids(records)).size, records.length);
  assert.equal(records.length, 12);
});

test("błąd przy starszych danych zostawia pobrane, a przy pierwszych jest zgłaszany", async () => {
  const rows = Array.from({ length: 300 }, (_, id) => ({ id, date: iso(id) }));
  const { request, calls } = service(rows, 100);
  const failing = async (params) => {
    if (calls.length) throw new Error("awaria");
    return request(params);
  };
  const { state, records } = await collect(failing, query());
  assert.equal(state.complete, false);
  assert.equal(state.error.message, "awaria");
  assert.ok(records.length === 99 && records.every(({ date }) => date >= state.coveredFrom));
  await assert.rejects(collectRcn(async () => { throw new Error("awaria"); }, query()), /awaria/);
});

test("starszy okres poszerzony przez usługę do gminy nie miesza się z miejscowością", async () => {
  let call = 0;
  const { state, records } = await collect(async () => ++call === 1
    ? { records: [{ id: 1, date: "2021-06-02" }, { id: 2, date: "2021-06-01" }],
      diagnostics: { wynik_ograniczony_limitem: true, kandydaci_przed_limitem: 5, limit_lokalnej_bazy: 2, used_teryt_gmina_fallback: false } }
    : { records: [{ id: 3, date: "2021-05-01" }], diagnostics: { used_teryt_gmina_fallback: true } }, query());
  assert.deepEqual(ids(records), [1]);
  assert.equal(state.complete, true);
});

test("ocena podobieństwa ma wspólny punkt odniesienia świeżości", async () => {
  const pages = [
    [{ id: 1, date: "2021-06-02", similarity_score: 80 }, { id: 2, date: "2021-06-01", similarity_score: 80 }],
    [{ id: 2, date: "2021-06-01", similarity_score: 80 }, { id: 3, date: "2020-06-01", similarity_score: 76 }],
  ];
  let call = 0;
  const { records } = await collect(async () => ({ records: pages[call],
    diagnostics: { wynik_ograniczony_limitem: call++ === 0, kandydaci_przed_limitem: 3, limit_lokalnej_bazy: 2 } }),
  query({ date_from: "2020-01-01" }));
  assert.deepEqual(records.map(({ similarity_score }) => similarity_score), [80, 80, 76]);

  call = 0;
  pages[0].forEach(row => { row.date = row.date.replace("2021", "2022"); });
  const older = await collect(async () => ({ records: pages[call],
    diagnostics: { wynik_ograniczony_limitem: call++ === 0, kandydaci_przed_limitem: 3, limit_lokalnej_bazy: 2 } }),
  query({ date_from: "2020-01-01", date_to: "2022-12-31" }));
  assert.deepEqual(older.records.map(({ similarity_score }) => similarity_score), [80, 76, 72]);
});

test("skrajne ceny odpadają według jednej reguły dla całego zbioru", () => {
  const rows = [100, 101, 102, 103, 104, 105, 106, 107, 1000, null].map(price_m2 => ({ price_m2 }));
  assert.deepEqual(withoutOutliers(rows).map(({ price_m2 }) => price_m2), [100, 101, 102, 103, 104, 105, 106, 107, null]);
  assert.equal(withoutOutliers(rows.slice(4)).length, 6);
});

test("podobne lokale są zawężane powierzchnią już w bazie usługi", () => {
  const [params] = serviceQueries("layer=lokale&similar_mode=true&subject_area=50&area_tolerance=20&exclude_outliers=true");
  assert.equal(params.get("exclude_outliers"), "false");
  assert.ok(Number(params.get("area_min")) <= 40 && Number(params.get("area_min")) > 39.9);
  assert.ok(Number(params.get("area_max")) >= 60 && Number(params.get("area_max")) < 60.1);
  assert.equal(serviceQueries("layer=dzialki&similar_mode=true&subject_area=50")[0].has("area_min"), false);
  assert.equal(serviceQueries("layer=lokale&similar_mode=false")[0].has("area_min"), false);
});

test("Warszawa, Kraków i Łódź są pytane kodami dzielnic, a inne gminy własnym kodem", () => {
  const whole = (layer, code, gmina) => serviceQueries(new URLSearchParams({ layer, area_admin_level: "gmina", gmina, gmina_teryt6: code }));
  assert.deepEqual(whole("dzialki", "126101", "Kraków").map(q => q.get("gmina_teryt6")), ["126102", "126103", "126104", "126105"]);
  assert.equal(whole("dzialki", "146501", "Warszawa").length, 18);
  assert.equal(whole("dzialki", "106101", "Łódź").length, 5);
  const [flats, ...rest] = whole("lokale", "146501", "Warszawa");
  assert.equal(rest.length, 0);
  assert.equal(flats.get("city"), "Warszawa");
  assert.equal(flats.has("gmina_teryt6") || flats.has("area_admin_level"), false);
  assert.equal(whole("lokale", "286201", "Olsztyn")[0].get("gmina_teryt6"), "286201");
});

test("dzielnice składają się na jeden wynik, a błąd jednej oznacza niepełny", async () => {
  const queries = ["a", "b", "c"].map(area => query({ area }));
  const answer = async (params) => ({ records: [{ id: params.get("area"), date: "2021-02-01" }], diagnostics: {} });
  let records = [];
  const state = await collectAreas(answer, queries, (page) => { records = records.concat(page); });
  assert.deepEqual(records.map(({ id }) => id), ["a", "b", "c"]);
  assert.equal(state.complete, true);
  assert.equal(state.total, 3);
  assert.equal(state.coveredFrom, "2021-01-01");
  const broken = await collectAreas(async (params) => {
    if (params.get("area") === "b") throw new Error("awaria");
    return answer(params);
  }, queries);
  assert.equal(broken.complete, false);
  assert.equal(broken.progress, "1 z 3 dzielnic");
});
