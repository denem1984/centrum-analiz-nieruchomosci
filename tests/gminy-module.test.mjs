import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { gminyModule } from "../app/js/modules/gminy/index.js";
import { clearTypedSubject, saveSubjectType } from "../app/js/location/typed-subject.js";

function mountGminy(context) {
  const { document } = createFakeDom();
  const create = document.createElement;
  document.createElement = (tag) => {
    const element = create(tag);
    element.classList = { toggle() {} };
    if (tag === "section") {
      Object.defineProperty(element, "innerHTML", {
        set(template) {
          for (const [, kind, name] of template.matchAll(/<([a-z]+)[^<>]*\bdata-part="([A-Za-z]+)"/g)) {
            const child = document.createElement(kind === "section" ? "div" : kind);
            child.dataset.part = name;
            element.append(child);
          }
        },
      });
    }
    return element;
  };
  const view = document.getElementById("module-view");
  const unmount = gminyModule.mount(view, { gminyDemo: true, ...context });
  return { view, unmount, part: (name) => view.querySelector(`[data-part="${name}"]`) };
}

test("profil gmin idzie za rodzajem z analizy RCN, dopóki nie zostanie wybrany ręcznie", () => {
  const location = { version: "2", source: "start", kind: "miejscowosc", match: "exact",
    voivodeship: { code: "28", name: "przykładowe" }, powiat: { code: "2801", name: "alfowy" },
    gmina: { terc7: "2801011", name: "Testowo", kind: 1 }, place: { simc7: "9999901", name: "Testowo" } };
  saveSubjectType(location, "mieszkanie");
  const { unmount, part } = mountGminy({ location });
  try {
    assert.equal(part("profile").value, "lokale");
    part("target").value = "Zurawin";
    part("target").dispatch("input");
    part("scope").value = "country";
    part("form").dispatch("submit");
    assert.equal(part("activeProfile").textContent, "Lokale mieszkalne");
    saveSubjectType(location, "dom");
    assert.equal(part("activeProfile").textContent, "Domy jednorodzinne", "gotowy ranking liczy się od nowa");
    part("profile").value = "dzialki";
    part("profile").dispatch("change");
    saveSubjectType(location, "mieszkanie");
    assert.equal(part("activeProfile").textContent, "Działki budowlane", "profil wybrany ręcznie zostaje");
  } finally {
    unmount();
    clearTypedSubject();
  }
});

test("Gminy montują filtr, wyszukują gminę i wyświetlają ranking z atrapą DOM", () => {
  const { view, unmount, part } = mountGminy({ localPreview: true });
  try {
    assert.ok(view.querySelector("[data-gminy]"));
    assert.equal(part("filters").disabled, false);
    assert.match(part("status").textContent, /24 gmin/);
    part("target").value = "Zurawin";
    part("target").dispatch("input");
    assert.equal(part("suggestions").children.length, 1);
    part("profile").value = "dzialki";
    part("scope").value = "country";
    assert.equal(part("form").dispatch("submit").defaultPrevented, true);
    assert.equal(part("targetName").textContent, "Żurawin");
    assert.equal(part("count").textContent, "23");
    assert.equal(part("ranking").children.length, 20);
  } finally {
    unmount();
  }
  assert.equal(view.children.length, 0);
});

test("odmowa pobrania wskaźników daje polski komunikat, a przycisk wczytuje je ponownie", async t => {
  const data = await readFile(new URL("../app/data/gminy/bdl.json", import.meta.url));
  let refused = true;
  t.mock.method(globalThis, "fetch", async () => {
    if (refused) throw new TypeError("Failed to fetch");
    return new Response(data);
  });
  const { unmount, part } = mountGminy({ gminyDemo: false });
  const settle = async check => { for (let i = 0; i < 100 && !check(); i += 1) await new Promise(resolve => setTimeout(resolve, 10)); };
  try {
    await settle(() => !part("retry").hidden);
    assert.equal(part("status").textContent, "Nie udało się pobrać wskaźników gmin. Spróbuj ponownie.");
    refused = false;
    part("retry").click();
    await settle(() => /kompletem/.test(part("status").textContent));
    assert.match(part("status").textContent, /gmin z kompletem/);
    assert.equal(part("retry").hidden, true);
  } finally {
    unmount();
  }
});
