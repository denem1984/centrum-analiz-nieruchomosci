import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { createMunicipalPogSnapshots, municipalPogAt, pogDetails, pogStatusLayer, readPogZones, zonesInPogBounds } from "../app/js/modules/dzialki/planning-pog.js";

const point = { lat: 53.1, lng: 17.1 };
const plan = { tytul: "Plan testowej gminy", nrUchwaly: "XI/42/2026", dataUchwaly: "2026-11-24", wejscieWZycie: "2026-12-17" };
const feature = {
  type: "Feature", bbox: [17, 53, 17.2, 53.2],
  properties: { oznaczenie: "12SU", symbol: "SU", maksWysokoscZabudowy: "12" },
  geometry: { type: "Polygon", coordinates: [[[17, 53], [17.2, 53], [17.2, 53.2], [17, 53.2], [17, 53]]] },
};
const snapshot = { plan, features: [feature], source: "GML gminy" };

// Ta sama strefa w zapisie kopii: pierwszy punkt bezwzględny, dalej przyrosty.
const copy = { v: 1, q: 10, p: ["teren usług"], f: [[{ oznaczenie: "12SU", symbol: "SU", maksWysokoscZabudowy: "12", profilPodstawowy: 0 },
  [[[170, 530, 2, 0, 0, 2, -2, 0, 0, -2]]]]], i: [["3OUZ", [[[170, 530, 1, 0, 0, 1, -1, 0, 0, -1]]]]] };

test("zapis kopii odtwarza strefy, profile i obszary uzupełnienia", () => {
  const { features, infill } = readPogZones(copy);
  assert.deepEqual(features[0].geometry.coordinates, [feature.geometry.coordinates]);
  assert.deepEqual(features[0].bbox, feature.bbox);
  assert.equal(features[0].properties.profilPodstawowy, "teren usług");
  assert.equal(infill[0].oznaczenie, "3OUZ");
  assert.equal(readPogZones({ ...copy, i: undefined }).infill, undefined);
  assert.throws(() => readPogZones({ type: "FeatureCollection", features: [] }), /Nieprawidłowe/);
});

test("urzędowe statusy POG są rozłączne, a nieznany status nie otrzymuje kategorii", () => {
  assert.equal(pogStatusLayer("https://example.org/codelist/adoption"), "pogPending");
  assert.equal(pogStatusLayer("w trakcie przyjmowania"), "pogPending");
  assert.equal(pogStatusLayer("w opracowaniu"), "pogDraftRu");
  assert.equal(pogStatusLayer("prawnie wiążący lub realizowany"), "pogAdopted");
  assert.equal(pogStatusLayer("uchylony"), null);
});

test("kopia POG otwiera się tylko w odpowiednim statusie, cache współdzieli plik między mapą i popupem", async () => {
  let today = "2026-12-16", reads = 0;
  const read = createMunicipalPogSnapshots({
    today: () => today, sources: { "998877": plan },
    fetchImpl: async (url, options) => {
      reads += 1;
      assert.equal(url, new URL("../app/data/pog/998877.json.gz", import.meta.url).href);
      assert.equal(options.method, "GET");
      return new Response(gzipSync(JSON.stringify(copy)));
    },
  });
  assert.equal(await read("998877", "pogAdopted"), null);
  assert.equal(await read("998877", "pogDraftRu"), null);
  const pending = await read("998877", "pogPending");
  assert.match(pending.plan.status, /oczekuje/);
  assert.equal(zonesInPogBounds(pending, [17.01, 53.01, 17.02, 53.02]).length, 1);
  assert.equal(municipalPogAt(pending, point).zones[0].oznaczenie, "12SU");
  assert.equal(municipalPogAt(pending, { lat: 54, lng: 17 }), null);
  today = "2026-12-17";
  assert.equal(await read("998877", "pogPending"), null);
  assert.equal((await read("998877", "pogAdopted")).plan.wejscieWZycie, "2026-12-17");
  assert.equal(reads, 1);
});

test("obszar uzupełnienia zabudowy z GML trafia do wyniku, a kopia bez tych danych niczego nie sugeruje", () => {
  const area = { oznaczenie: "3OUZ", bbox: feature.bbox, geometry: feature.geometry };
  assert.deepEqual(municipalPogAt({ ...snapshot, infill: [area] }, point).infill, ["3OUZ"]);
  assert.deepEqual(municipalPogAt({ ...snapshot, infill: [] }, point).infill, []);
  assert.equal("infill" in municipalPogAt(snapshot, point), false);
});

test("kopia z wykazu uchwał otwiera się według daty, a nieważna uchwała jej nie pokazuje", async () => {
  let act = plan;
  const read = createMunicipalPogSnapshots({ today: () => "2026-12-20", sources: {}, acts: async () => ({ act, zones: true }),
    fetchImpl: async () => new Response(gzipSync(JSON.stringify(copy))) });
  const found = municipalPogAt(await read("998877", "pogAdopted"), { lat: 53.05, lng: 17.05 });
  assert.deepEqual([found.zones[0].oznaczenie, found.infill, found.plan.nrUchwaly], ["12SU", ["3OUZ"], "XI/42/2026"]);
  assert.match(found.source, /Dziennika Urzędowego/);
  assert.equal(await read("998877", "pogPending"), null);
  act = { ...plan, uniewaznienie: { tytul: "Rozstrzygnięcie" } };
  assert.equal(await read("998877", "pogAdopted"), null);
  assert.equal(await createMunicipalPogSnapshots({ sources: {}, acts: async () => ({ act: plan, zones: false }) })("998877", "pogAdopted"), null);
});

test("każda kopia stref ma wpis w wykazie i odwrotnie, a strefy miast leżą na swoim miejscu", async () => {
  const folder = new URL("../app/data/pog/", import.meta.url), names = await readdir(folder);
  const copies = names.filter(name => name.endsWith(".json.gz")).map(name => name.slice(0, 6));
  const listed = [];
  for (const name of names.filter(item => item.startsWith("uchwaly-"))) {
    for (const [code, row] of Object.entries(JSON.parse(await readFile(new URL(name, folder))).gminy)) if (row.s) listed.push(code);
  }
  assert.deepEqual(copies.filter(code => code !== "281803").sort(), listed.sort());
  const read = createMunicipalPogSnapshots({ today: () => "2026-12-22", fetchImpl: async url => new Response(await readFile(new URL(url))),
    acts: async code => {
      const row = JSON.parse(await readFile(new URL("uchwaly-" + code.slice(0, 2) + ".json", folder))).gminy[code];
      return { act: { nrUchwaly: row.nr, wejscieWZycie: row.w }, zones: Boolean(row.s) };
    } });
  for (const [code, layerId, lat, lng, zone] of [["306101", "pogAdopted", 51.7628, 18.0853, "101SW"], ["246201", "pogAdopted", 50.348, 18.915, "96SU"],
    ["226401", "pogAdopted", 54.4418, 18.5601, "7SK"], ["306201", "pogPending", 52.223, 18.251, "24SK"]]) {
    assert.equal(await read(code, layerId === "pogAdopted" ? "pogPending" : "pogAdopted"), null, code);
    assert.deepEqual(municipalPogAt(await read(code, layerId), { lat, lng }).zones.map(item => item.oznaczenie), [zone], code);
  }
  assert.equal(readPogZones(JSON.parse(gunzipSync(await readFile(new URL("281803.json.gz", folder))))).features.length, 2593);
});

test("nieodczytana kopia stref oznacza wynik niepełny, a nie brak strefy", async () => {
  const options = { signal: new AbortController().signal, fetchImpl: async () => Response.json({ type: "FeatureCollection", features: [] }), municipal: () => null };
  assert.equal((await pogDetails("pogAdopted", point, { ...options, snapshot: async () => { throw new Error("offline"); } })).incomplete, true);
  assert.equal((await pogDetails("pogAdopted", point, { ...options, snapshot: () => null })).incomplete, false);
});

test("popup ma dane gminne przy awarii RU, a awarię dwóch źródeł odróżnia od poprawnego pustego wyniku", async () => {
  const signal = new AbortController().signal;
  const failed = async () => new Response(null, { status: 503 });
  const empty = async () => Response.json({ type: "FeatureCollection", features: [] });
  const offline = async () => { throw Error("niedostępny gminny WMS"); };
  const copied = await pogDetails("pogPending", point, {
    signal, fetchImpl: failed, municipal: offline, snapshot: () => municipalPogAt(snapshot, point),
  });
  assert.equal(copied.zones[0].oznaczenie, "12SU");
  assert.equal(copied.plan.wejscieWZycie, "2026-12-17");
  const municipality = await pogDetails("pogAdopted", point, {
    signal, fetchImpl: failed, municipal: () => ({ zones: [{ oznaczenie: "77SW" }], source: "Gminny WMS" }), snapshot: () => null,
  });
  assert.equal(municipality.zones[0].oznaczenie, "77SW");
  await assert.rejects(pogDetails("pogPending", point, {
    signal, fetchImpl: failed, municipal: offline, snapshot: () => null,
  }));
  assert.deepEqual(await pogDetails("pogPending", point, {
    signal, fetchImpl: empty, municipal: () => null, snapshot: () => null,
  }), { zones: [], plan: null, incomplete: false });
});

test("data wejścia w życie uzupełnia tylko tę samą wersję aktu", async () => {
  const request = wersja => pogDetails("pogPending", point, {
    signal: new AbortController().signal,
    fetchImpl: async () => Response.json({ type: "FeatureCollection", features: [
      { properties: { Tytuł: "PLAN TESTOWEJ GMINY", "Wersja obowiązuje od": wersja } },
      { properties: { Oznaczenie: "12SU" } },
    ] }),
    municipal: () => null,
    snapshot: () => municipalPogAt(snapshot, point),
  });
  assert.equal((await request("24.11.2026")).plan.wejscieWZycie, plan.wejscieWZycie);
  assert.equal((await request("01.12.2026")).plan.wejscieWZycie, undefined);
});
