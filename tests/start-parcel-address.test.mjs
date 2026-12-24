import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { contextStore } from "../app/js/context.js";
import { mountSharedStart } from "../app/js/location/start-ui.js";
import { demoParcelId } from "../app/js/location/start-demo.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const saved = {
  version: "2", source: "start", kind: "dzialka", match: "exact",
  voivodeship: { code: "28", name: "warmińsko-mazurskie" }, powiat: { code: "2862", name: "Olsztyn" },
  gmina: { terc7: "2862011", name: "Olsztyn", kind: 1 }, place: { simc7: "0964465", name: "Olsztyn", terc7: "2862011" },
  street: { ulic5: "38564", name: "al. Warszawska", simc7: "0964465" },
  district: { id: "286201_1.0001", name: "Obręb przykładowy" }, parcel: { id: demoParcelId },
};

async function until(check) {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail("Formularz nie odpowiedział.");
}

test("działka wybrana w Start zapamiętuje numer domu", async t => {
  // Słowniki TERYT z aplikacji, bez połączeń z siecią.
  t.mock.method(globalThis, "fetch", async url => {
    const name = String(url).split("?")[0].split("/").at(-1);
    return new Response(await readFile(new URL("../app/data/location/" + name, import.meta.url)));
  });
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  const mount = location => mountSharedStart(document.body, {
    startDemo: true, location, setContext: value => contextStore.set(value),
  });
  const ready = () => until(() => part("status").textContent === "Wczytano wspólną lokalizację." && !part("submit").disabled);

  let unmount = mount(saved);
  await ready();
  const house = part("house");
  assert.equal(house.parentElement.hidden, false);
  assert.equal(house.disabled, false);
  house.value = " 1A ";
  part("form").dispatch("submit");
  await until(() => contextStore.get().street?.number);
  const location = contextStore.get();
  assert.equal(location.street.number, "1A");
  assert.equal(location.kind, "dzialka");
  assert.equal(location.parcel.id, demoParcelId);
  assert.equal(location.point.role, "parcel");
  unmount();

  // Powrót do Startu przywraca wpisany numer.
  document.body.replaceChildren();
  unmount = mount(location);
  await ready();
  assert.equal(part("house").value, "1A");
  part("mode").value = "area";
  part("mode").dispatch("change");
  assert.equal(part("house").parentElement.hidden, true);
  unmount();
  contextStore.clear?.();
});
