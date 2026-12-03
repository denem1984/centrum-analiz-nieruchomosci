import assert from "node:assert/strict";
import test from "node:test";
import { toolLink, openLinkedTool } from "../app/js/modules/narzedzia/window.js";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

test("widoczne dokumenty planu zachowują dosłowne etykiety, opis i nazwę z odpowiedzi", () => {
  const { document } = createFakeDom();
  const target = document.createElement("section");
  const text = '<strong data-fixture="opis">Żółć & działka</strong>';
  renderMpzp(document, target, { plans: [{
    tytul: text, zone: text, links: [{ label: text, href: "https://example.test/plan" }],
  }] });
  assert.equal(target.querySelectorAll("strong").length, 0);
  assert.equal(target.querySelector("a").textContent, text);
  assert.match(target.textContent, /Żółć & działka/);
});

test("odnośnik zapisany w lokalnym katalogu jest ponownie sprawdzany przed nawigacją", () => {
  assert.equal(toolLink("data:text/plain,fikcyjny"), null);
  assert.equal(toolLink("file:///C:/test.html"), null);
  assert.equal(toolLink("https://example.test/ok"), "https://example.test/ok");
  const opened = [];
  const event = { preventDefault() {}, button: 0 };
  openLinkedTool({ open: (...args) => opened.push(args) }, event, "data:text/plain,fikcyjny");
  openLinkedTool({ open: (...args) => opened.push(args) }, event, "https://example.test/ok");
  assert.equal(opened.length, 1);
  assert.equal(opened[0][0], "https://example.test/ok");
  assert.match(opened[0][2], /noopener/);
});
