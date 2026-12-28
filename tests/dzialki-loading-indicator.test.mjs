import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { layerProgress, mountLoadingIndicator } from "../app/js/modules/dzialki/loading-indicator.js";

test("znak rozróżnia wczytywanie, brak części warstwy i zwykłą podpowiedź", () => {
  assert.deepEqual(layerProgress([
    { label: "MPZP", state: "loading", failed: true }, { label: "MPZP", state: "loading" },
    { label: "Kontury", state: "incomplete", failed: true }, { label: "Numery", state: "error", failed: true },
    { label: "Nachylenie", state: "incomplete", failed: false }, { label: "Podkład", state: "ready", failed: false },
  ]), { loading: ["MPZP"], failed: ["Kontury", "Numery"], done: ["Podkład"] });
});

test("znak pojawia się po chwili, znika po wczytaniu i pozwala ponowić albo ukryć brak", t => {
  const { document } = createFakeDom(), viewport = document.createElement("div");
  let layers = [{ label: "MPZP", state: "loading" }], clock = 0, retries = 0;
  const indicator = mountLoadingIndicator(viewport, { read: () => layers, retry: () => { retries += 1; }, intervalMs: 1e6, now: () => clock });
  t.after(() => indicator.cleanup());
  const root = viewport.children[0], [text, again, close] = root.children;
  const after = ms => { clock += ms; indicator.update(); };
  after(0);
  assert.equal(root.hidden, true, "krótkie wczytywanie nie miga");
  after(600);
  assert.equal(root.hidden, false);
  assert.equal(text.textContent, "Wczytywanie: MPZP");
  assert.equal(again.hidden, true);
  layers = [{ label: "MPZP", state: "complete" }];
  after(300);
  assert.equal(root.hidden, true);
  layers = [{ label: "MPZP", state: "incomplete", failed: true }];
  after(300);
  after(600);
  assert.equal(text.textContent, "Nie wczytano w całości: MPZP");
  again.dispatch("click");
  assert.equal(retries, 1);
  close.dispatch("click");
  assert.equal(root.hidden, true);
  after(600);
  assert.equal(root.hidden, true, "ukryty komunikat nie wraca sam");
  layers = [{ label: "MPZP", state: "complete" }];
  after(300);
  layers = [{ label: "MPZP", state: "error", failed: true }];
  after(300);
  after(600);
  assert.equal(root.hidden, false, "nowy brak po udanym wczytaniu znów jest widoczny");
  layers = null;
  after(300);
  assert.equal(root.hidden, true);
});
