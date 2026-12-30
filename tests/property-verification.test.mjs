import test from "node:test";
import assert from "node:assert/strict";
import { climateForMunicipality, climateRows, createClimateClient, createPropertyVerification, energyRows,
  parseEnergy, verificationReport } from "../app/js/location/property-verification.js";

const olsztyn = {
  version: "2", kind: "gmina", source: "start", match: "exact",
  voivodeship: { code: "28", name: "Warmińsko-mazurskie" },
  powiat: { code: "2862", name: "Olsztyn" },
  gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 },
};
const wykaz = {
  scope: "unit", number: "SCHE/TEST/1", address: "Przykładowo, ul. Fikcyjna 1", unitNumber: "2A",
  issued: "2025-03-04", validUntil: "2035-03-04", eu: "20,5", ek: "30", ep: "45.25", oze: "0", co2: "0,00456",
};
const result = (...rows) => ({ status: "fulfilled", value: new Map(rows) });
const failed = { status: "rejected" };
const date = "2026-12-01";
const flood = "https://ryzyko.ios.gov.pl/v1/point/water/flood/risk/rcp85/2041";
const flooding = "https://ryzyko.ios.gov.pl/v1/point/water/flooding/risk/rcp85/2041";
function payload(hazard, data, overrides = {}) {
  return {
    info: { sector_id: "water", area_type: "gmina", danger_id: hazard,
      scenario: "rcp85", decade: "2041-2050", variable: "risk", ...overrides },
    data,
  };
}

test("Klimada pobiera i waliduje obie serie, używa cache oraz ponawia tylko brakującą serię", async () => {
  const calls = [];
  let repaired = false;
  const client = createClimateClient({
    fetchImpl: async (url, options) => {
      calls.push(url);
      assert.equal(options.credentials, "omit");
      const hazard = url === flood ? "flood" : "flooding";
      const rows = [{ area: "2862011", value: 3 }, { area: "0201011", value: 2 },
        { area: "0201011", value: 5 }, { area: "0201022", value: 0 }];
      return Response.json(payload(hazard, rows, url === flooding && !repaired ? { scenario: "rcp45" } : {}));
    },
  });
  const [first, concurrent] = await Promise.all([client.read(), client.read()]);
  assert.deepEqual(calls, [flood, flooding]);
  assert.equal(first[0].value.get("2862011"), 3);
  assert.equal(first[0].value.get("0201011"), null);
  assert.equal(first[0].value.get("0201022"), null);
  assert.equal(first[1].status, "rejected");
  assert.equal(concurrent[1].status, "rejected");
  repaired = true;
  assert.equal((await client.read())[1].status, "fulfilled");
  assert.deepEqual(calls, [flood, flooding, flooding]);
});

test("Klimada pokazuje klasy liczbowe i braki z obsługą kanonicznego i historycznego TERYT", () => {
  const classes = climateForMunicipality(olsztyn, [result(["2862011", 3]), result(["2862011", 4])], date);
  assert.deepEqual(climateRows(classes), [
    "Olsztyn · TERYT 2862011", "Powodzie · 3/5", "Podtopienia · 4/5", "Odczyt 1 gru 2026 · ocena na poziomie gminy",
  ]);
  const incomplete = climateForMunicipality(olsztyn, [result(["2862011", 4]), failed], date);
  assert.deepEqual(climateRows(incomplete).slice(1, 3), ["Powodzie · 4/5", "Podtopienia · Usługa niedostępna"]);
  const divided = { ...olsztyn, gmina: { terc7: "2404125", name: "Olsztyn – obszar wiejski" },
    canonicalGmina: { terc7: "2404123", name: "Olsztyn" } };
  const historical = climateForMunicipality(divided, [result(["2404122", 5]), result(["2404122", 3])], date);
  assert.deepEqual(historical.hazards.map(({ level }) => level), [5, 3]);
  assert.match(climateRows(historical).join("\n"), /historyczny TERYT 2404122/);
  assert.deepEqual(climateForMunicipality(olsztyn, [result(["2404122", 1]), result(["2404122", 2])], date)
    .hazards.map(({ level }) => level), [null, null]);
  assert.equal(climateForMunicipality(divided, [result(["2404123", null], ["2404122", 5]), failed], date).hazards[0].level, null);
});

test("świadectwo zachowuje zakres lokalu, jednostki, polskie ułamki, zero i termin ważności", () => {
  const energy = parseEnergy(wykaz, date);
  assert.deepEqual(energy.values, { eu: 20.5, ek: 30, ep: 45.25, oze: 0, co2: 0.00456 });
  assert.match(energyRows(energy).join("\n"), /Fikcyjna 1 · lokal 2A.*\n.*\n.*EU 20,5.*EP 45,25.*\n.*Udział OZE 0 %.*0,00456/);
  assert.equal(energyRows(parseEnergy({ ...wykaz, validUntil: "2025-03-05" }, date))[2], "Wystawiono 4 mar 2025 · ważne do 5 mar 2025");
  assert.throws(() => parseEnergy({ ...wykaz, issued: "2025-02-29" }, date), /datę wystawienia/);
  assert.throws(() => parseEnergy({ ...wykaz, unitNumber: "" }, date), /numer lokalu/);
  assert.throws(() => parseEnergy({ ...wykaz, oze: "101" }, date), /Udział OZE/);
  assert.equal(parseEnergy({ scope: "vacant" }, date).scope, "vacant");
  const climate = climateForMunicipality(olsztyn, [result(["2862011", 1]), result(["2862011", 2])], date);
  assert.equal(verificationReport({ climate, energy }).state, "ready");
  assert.equal(verificationReport({ climate, energy: parseEnergy({ scope: "unconfirmed" }, date) }).state, "partial");
});

test("spóźniona odpowiedź i świadectwo nie przechodzą do kolejnej lokalizacji", async () => {
  const jobs = [];
  const store = createPropertyVerification({ client: { read: () => new Promise(resolve => jobs.push(resolve)) } });
  store.useLocation(olsztyn);
  await Promise.resolve();
  store.saveEnergy(wykaz);
  store.useLocation(structuredClone(olsztyn));
  assert.equal(jobs.length, 1);
  assert.equal(store.get().state.energy.number, wykaz.number);
  const elsewhere = { ...olsztyn, kind: "miejscowosc", place: { simc7: "0964465", name: "Olsztyn" } };
  store.useLocation(elsewhere);
  assert.equal(store.get().state.energy, null);
  jobs[0]([result(["2862011", 5]), result(["2862011", 5])]);
  await Promise.resolve();
  assert.equal(store.get().state.climate, null);
  jobs[1]([result(["2862011", 1]), result(["2862011", 3])]);
  await Promise.resolve();
  assert.deepEqual(store.get().state.climate.hazards.map(({ level }) => level), [1, 3]);
  store.useLocation(null);
  assert.equal(store.get().state, null);
});

test("po odmowie Klimady wynik uzupełnia się sam, najwyżej dwa razy i tylko dla tej samej lokalizacji", async () => {
  const timers = [], settle = () => new Promise(resolve => setImmediate(resolve));
  let reads = 0, answer = [failed, failed];
  const store = createPropertyVerification({ client: { read: async () => { reads += 1; return answer; } },
    later: (callback, delay) => { assert.equal(delay, 60_000); timers.push(callback); } });
  store.useLocation(olsztyn);
  await settle();
  assert.equal(store.get().state.climate.hazards[0].reason, "Usługa niedostępna");
  timers.shift()();
  assert.ok(store.get().state.climate, "w czasie ponawiania zostaje poprzedni wynik");
  await settle();
  timers.shift()();
  await settle();
  assert.equal(reads, 3);
  assert.equal(timers.length, 0);
  void store.retryClimate();
  await settle();
  answer = [result(["2862011", 1]), result(["2862011", 3])];
  timers.shift()();
  await settle();
  assert.deepEqual(store.get().state.climate.hazards.map(({ level }) => level), [1, 3]);
  assert.equal(timers.length, 0);
  answer = [failed, failed];
  store.useLocation({ ...olsztyn, kind: "miejscowosc", place: { simc7: "0964465", name: "Olsztyn" } });
  await settle();
  store.useLocation(null);
  const before = reads;
  timers.shift()();
  await settle();
  assert.equal(reads, before, "po zmianie lokalizacji nie pyta");
});
