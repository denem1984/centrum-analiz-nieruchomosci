import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createMunicipalPogSnapshots, municipalPogAt, pogDetails, pogStatusLayer, zonesInPogBounds } from "../app/js/modules/dzialki/planning-pog.js";

const point = { lat: 53.1, lng: 17.1 };
const plan = { tytul: "Plan testowej gminy", nrUchwaly: "XI/42/2026", dataUchwaly: "2026-11-24", wejscieWZycie: "2026-12-17" };
const feature = {
  type: "Feature", bbox: [17, 53, 17.2, 53.2],
  properties: { oznaczenie: "12SU", symbol: "SU", maksWysokoscZabudowy: "12" },
  geometry: { type: "Polygon", coordinates: [[[17, 53], [17.2, 53], [17.2, 53.2], [17, 53.2], [17, 53]]] },
};
const snapshot = { plan, features: [feature], source: "GML gminy" };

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
      assert.equal(url, new URL("../app/data/pog/998877.geojson.gz", import.meta.url).href);
      assert.equal(options.method, "GET");
      return new Response(gzipSync(JSON.stringify({ type: "FeatureCollection", features: [feature] })));
    },
  });
  assert.equal(await read("998877", "pogAdopted"), null);
  assert.equal(await read("998877", "pogDraftRu"), null);
  const pending = await read("998877", "pogPending");
  assert.match(pending.plan.status, /oczekuje/);
  assert.deepEqual(zonesInPogBounds(pending, [17.01, 53.01, 17.02, 53.02]), [feature]);
  assert.equal(municipalPogAt(pending, point).zones[0].oznaczenie, "12SU");
  assert.equal(municipalPogAt(pending, { lat: 54, lng: 17 }), null);
  today = "2026-12-17";
  assert.equal(await read("998877", "pogPending"), null);
  assert.equal((await read("998877", "pogAdopted")).plan.wejscieWZycie, "2026-12-17");
  assert.equal(reads, 1);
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
