import assert from "node:assert/strict";
import test from "node:test";
import { toolsModule } from "../app/js/modules/narzedzia/index.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

test("Narzędzia uruchamiają się z lokalną blokadą i bez wczytywania biblioteki", () => {
  const { document, window } = createFakeDom();
  document.defaultView = window;
  let opened = false;
  window.indexedDB = { open() { opened = true; } };
  const container = document.createElement("main");
  const cleanup = toolsModule.mount(container);
  assert.match(container.textContent, /Wpisz kod dostępu/);
  assert.equal(container.querySelector("#tools-pin").required, true);
  assert.equal(container.querySelector("#tools-pin-confirm"), null);
  assert.equal(container.querySelector("#tools-add-form").hidden, true);
  assert.deepEqual(container.querySelector("#tools-add-form").querySelectorAll("input").map(input => input.type), ["text", "url"]);
  assert.equal(container.querySelector("section.tools-library").hidden, true);
  assert.equal(container.querySelector("iframe"), null);
  assert.equal(opened, false);
  cleanup();
});
