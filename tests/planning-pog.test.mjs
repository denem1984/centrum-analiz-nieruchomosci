import test from "node:test";
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { pogDetails, pogStatusLayer } from "../app/js/modules/dzialki/planning-pog.js";

const point = { lat: 53.1, lng: 17.1 };
const signal = new AbortController().signal;
const failed = async () => new Response(null, { status: 503 });
const empty = async () => Response.json({ type: "FeatureCollection", features: [] });
const offline = async () => { throw Error("niedostępny gminny WMS"); };

test("urzędowe statusy POG są rozłączne, a nieznany status nie otrzymuje kategorii", () => {
  assert.equal(pogStatusLayer("https://example.org/codelist/adoption"), "pogPending");
  assert.equal(pogStatusLayer("w trakcie przyjmowania"), "pogPending");
  assert.equal(pogStatusLayer("w opracowaniu"), "pogDraftRu");
  assert.equal(pogStatusLayer("prawnie wiążący lub realizowany"), "pogAdopted");
  assert.equal(pogStatusLayer("uchylony"), null);
});

test("aplikacja nie zawiera zapisanych danych planów ogólnych", async () => {
  await assert.rejects(access(new URL("../app/data/pog/", import.meta.url)));
});

test("popup ma dane gminne przy awarii RU, a awarię dwóch źródeł odróżnia od poprawnego pustego wyniku", async () => {
  const municipality = await pogDetails("pogAdopted", point, {
    signal, fetchImpl: failed, municipal: () => ({ zones: [{ oznaczenie: "77SW" }], source: "Gminny WMS" }),
  });
  assert.equal(municipality.zones[0].oznaczenie, "77SW");
  await assert.rejects(pogDetails("pogPending", point, { signal, fetchImpl: failed, municipal: offline }));
  assert.equal((await pogDetails("pogPending", point, { signal, fetchImpl: empty, municipal: offline })).incomplete, true);
  assert.deepEqual(await pogDetails("pogPending", point, { signal, fetchImpl: empty, municipal: () => null }),
    { zones: [], plan: null, incomplete: false });
});

test("strefa z Rejestru ma pierwszeństwo i nie wywołuje usługi gminy", async () => {
  let asked = 0;
  const result = await pogDetails("pogAdopted", point, { signal, municipal: () => { asked += 1; return null; },
    fetchImpl: async () => Response.json({ type: "FeatureCollection", features: [{ properties: { Oznaczenie: "12SU" } }] }) });
  assert.equal(result.zones[0].oznaczenie, "12SU");
  assert.equal(asked, 0);
});
