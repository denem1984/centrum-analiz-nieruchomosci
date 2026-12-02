import test from "node:test";
import assert from "node:assert/strict";
import { reportTileState, waitForReportLayers } from "../app/js/modules/dzialki/report-readiness.js";

test("zapis czeka na brakujący kafelek i pomija przejściowe ostrzeżenie", async () => {
  let reads = 0;
  const pending = [];
  const notices = await waitForReportLayers(() => {
    const loaded = Math.min(2, ++reads);
    return [reportTileState("Kontury budynków", { loaded, total: 2 }, true)];
  }, {
    signal: new AbortController().signal, timeoutMs: 300, intervalMs: 1, settleMs: 0,
    onWait: labels => pending.push(...labels),
  });
  assert.deepEqual(pending, ["Kontury budynków"]);
  assert.deepEqual(notices, []);
});

test("po limicie zapis nazywa warstwy niepełne i oczekujące", async () => {
  const notices = await waitForReportLayers(() => [
    { label: "MPZP", state: "incomplete", detail: "WMS gminny niedostępny" },
    reportTileState("OpenStreetMap", { loaded: 2, total: 3 }, true),
    reportTileState("Kontury działek", { loaded: 3, total: 3 }, false),
  ], { signal: new AbortController().signal, timeoutMs: 0 });
  assert.deepEqual(notices, ["MPZP – WMS gminny niedostępny", "OpenStreetMap – upłynął czas oczekiwania. 2/3 kafelków wczytanych"]);
});

test("zmiana widoku lub zamknięcie modułu przerywa oczekiwanie", async () => {
  const controller = new AbortController();
  const pending = [reportTileState("MPZP", { loaded: 0, total: 1 }, true)];
  let sameView = true;
  const notices = await waitForReportLayers(() => sameView ? pending : null, {
    signal: controller.signal, intervalMs: 1, onWait: () => { sameView = false; },
  });
  assert.equal(notices, null);
  const task = waitForReportLayers(() => pending, { signal: controller.signal });
  controller.abort();
  await assert.rejects(task, { name: "AbortError" });
});
