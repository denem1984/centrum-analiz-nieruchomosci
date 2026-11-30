import assert from "node:assert/strict";
import test from "node:test";
import { toolsModule } from "../app/js/modules/narzedzia/index.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

test("Narzędzia uruchamiają się z lokalną blokadą i bez wczytywania biblioteki", () => {
  const { document, window } = createFakeDom();
  document.defaultView = window;
  let opened = false;
  window.indexedDB = { open() { opened = true; } };
  window.localStorage = { getItem: () => null };
  const container = document.createElement("main");
  const cleanup = toolsModule.mount(container);
  assert.match(container.querySelector(".tools-gate")?.textContent ?? container.textContent, /Ustaw kod dostępu/);
  assert.equal(container.querySelector("#tools-pin-confirm").required, true);
  assert.equal(container.querySelector("#tools-add-form").hidden, true);
  assert.equal(opened, false);
  cleanup();
});
