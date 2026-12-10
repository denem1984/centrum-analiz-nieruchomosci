import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { APP_STAGE, BACKENDS } from "../app/js/config.js";
import { ALLOWLIST, ALLOWED_METHODS } from "../scripts/m1-probe.mjs";

test("wersja aplikacji zgadza się z aktualnym stanem projektu", async () => {
  assert.match(APP_STAGE, /^\d{4}\.\d{2}\.\d{2}$/);
  const state = await readFile(new URL("../docs/PROJECT_STATE.md", import.meta.url), "utf8");
  assert.ok(state.split(/\r?\n/).slice(0, 40)
    .includes("Wersja Centrum pochodzi z [`APP_STAGE`](../app/js/config.js)."));
  const html = await readFile(new URL("../app/index.html", import.meta.url), "utf8");
  assert.match(html, /<p id="app-version">Centrum Analiz Nieruchomości<\/p>/);
  assert.ok(!html.includes(APP_STAGE));
});

test("trasy zdrowia i metody zgadzają się z allowlistą sond", () => {
  assert.deepEqual(ALLOWED_METHODS, ["GET", "OPTIONS"]);
  for (const [id, backend] of Object.entries(BACKENDS)) {
    assert.equal(backend.id, id);
    const allowed = ALLOWLIST[id]?.[backend.healthPath];
    assert.ok(allowed, "brak ścieżki w allowliście: " + id);
    assert.ok(allowed.methods.includes("GET"), "brak GET w allowliście: " + id);
    const getPaths = Object.entries(ALLOWLIST[id])
      .filter(([, rules]) => rules.methods.includes("GET"))
      .map(([path]) => path);
    assert.deepEqual(getPaths, [backend.healthPath]);
  }
});
