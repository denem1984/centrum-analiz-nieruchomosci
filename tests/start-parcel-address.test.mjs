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

// Słowniki TERYT z aplikacji, bez połączeń z siecią.
const mockCatalog = (t, address) => t.mock.method(globalThis, "fetch", async url => {
  if (new URL(url).searchParams.has("address")) return address(new URL(url).searchParams);
  const name = String(url).split("?")[0].split("/").at(-1);
  return new Response(await readFile(new URL("../app/data/location/" + name, import.meta.url)));
});

test("lista miejscowości zaczyna się od dokładnej nazwy i miast", async t => {
  mockCatalog(t);
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  const unmount = mountSharedStart(document.body, { setContext: value => contextStore.set(value) });
  await until(() => !part("submit").disabled);
  part("mode").value = "address";
  part("mode").dispatch("change");
  const search = async name => {
    part("place-query").value = name;
    part("find-place").dispatch("click");
    await until(() => part("place").children.length > 1 && part("status").textContent !== "Wyszukiwanie w słowniku SIMC…");
    return part("place").children.slice(1, 4).map(option => option.textContent.split(" · ").slice(0, 2).join(", "));
  };
  await until(() => !part("submit").disabled);
  assert.equal((await search("Toruń"))[0], "Toruń, miasto");
  assert.deepEqual((await search("toru"))[0], "Toruń, miasto");
  // Miasto stoi przed wsiami o tej samej nazwie.
  const [first, second] = await search("Opole");
  assert.equal(first, "Opole, miasto");
  assert.match(second, /^Opole, /);
  unmount();
});

test("wieś bez ulic pozwala podać numer domu i zapisuje adres", async t => {
  const asked = [];
  mockCatalog(t, params => {
    asked.push([params.get("address"), params.get("teryt")]);
    return Response.json({ results: {} });
  });
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  const mount = location => mountSharedStart(document.body, { location, setContext: value => contextStore.set(value) });
  let unmount = mount();
  await until(() => !part("submit").disabled);
  part("mode").value = "address";
  part("mode").dispatch("change");
  await until(() => !part("submit").disabled);
  part("place-query").value = "Krasienin";
  part("find-place").dispatch("click");
  await until(() => part("place").children.some(option => option.value === "0387536"));
  assert.equal(part("house").disabled, true);
  part("place").value = "0387536";
  part("place").dispatch("change");
  await until(() => !part("house").disabled);
  part("house").value = " 20 ";
  part("form").dispatch("submit");
  await until(() => contextStore.get().place?.number);
  const location = contextStore.get();
  assert.equal(location.kind, "adres");
  assert.deepEqual(location.place, { simc7: "0387536", name: "Krasienin", terc7: "0609112", number: "20" });
  assert.equal(location.street, undefined);
  assert.deepEqual(asked[0], ["Krasienin, 20", "0609"]);
  unmount();

  document.body.replaceChildren();
  unmount = mount(location);
  await until(() => part("house").value);
  assert.equal(part("mode").value, "address");
  assert.equal(part("house").value, "20");
  assert.equal(part("house").disabled, false);
  unmount();
  contextStore.clear?.();
});

test("wpisywanie nazwy ulicy blokuje numer, aż ulica zostanie wybrana", async t => {
  mockCatalog(t);
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  const unmount = mountSharedStart(document.body, { startDemo: true, location: saved, setContext: value => contextStore.set(value) });
  await until(() => part("status").textContent === "Wczytano wspólną lokalizację." && !part("submit").disabled);
  part("house").value = "5";
  part("street-filter").value = "bałtycka";
  part("street-filter").dispatch("input");
  assert.equal(part("house").value, "");
  assert.equal(part("house").disabled, true);
  part("street").value = part("street").children[1].value;
  part("street").dispatch("change");
  assert.equal(part("house").disabled, false);
  unmount();
});

test("działka wybrana w Start zapamiętuje numer domu", async t => {
  mockCatalog(t);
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

test("po odmowie słownika gmin i ulic Start wraca do pracy bez odświeżania strony", async t => {
  let refused = /units\.json/;
  const files = t.mock.method(globalThis, "fetch", async url => {
    const name = String(url).split("?")[0].split("/").at(-1);
    if (refused?.test(name)) throw new TypeError("Failed to fetch");
    return new Response(await readFile(new URL("../app/data/location/" + name, import.meta.url)));
  });
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  const unmount = mountSharedStart(document.body, { setContext: value => contextStore.set(value) });
  await until(() => !part("retry").hidden);
  assert.equal(part("status").textContent, "Nie udało się pobrać danych. Spróbuj ponownie.");
  refused = /streets-/;
  part("retry").click();
  await until(() => part("voiv").children.length === 17 && !part("submit").disabled);
  assert.equal(part("retry").hidden, true);
  part("mode").value = "address";
  part("mode").dispatch("change");
  await until(() => !part("submit").disabled);
  part("place-query").value = "Lubaczów";
  part("find-place").click();
  await until(() => part("place").children.some(option => option.value === "0972447"));
  part("place").value = "0972447";
  part("place").dispatch("change");
  await until(() => !part("retry").hidden);
  assert.match(part("status").textContent, /Nie udało się wczytać ulic/);
  refused = null;
  part("retry").click();
  await until(() => part("street").children.length > 10);
  assert.equal(part("place").value, "0972447");
  assert.ok(files.mock.callCount() > 0);
  unmount();
});

test("po odmowie słownika gmin wczytuje go też następna czynność w formularzu", async t => {
  let refused = true;
  t.mock.method(globalThis, "fetch", async url => {
    if (refused) throw new TypeError("Failed to fetch");
    return new Response(await readFile(new URL("../app/data/location/" + String(url).split("/").at(-1), import.meta.url)));
  });
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  const unmount = mountSharedStart(document.body, { setContext: value => contextStore.set(value) });
  await until(() => !part("retry").hidden);
  refused = false;
  part("mode").value = "area";
  part("mode").dispatch("change");
  await until(() => part("voiv").children.length === 17 && !part("submit").disabled);
  assert.equal(part("retry").hidden, true);
  unmount();
});

test("odmowa usługi adresowej nie wygląda jak brak adresu i nie zmienia zapisanego położenia", async t => {
  let refused = false;
  mockCatalog(t, () => {
    if (refused) throw new TypeError("Failed to fetch");
    return Response.json({ results: {} });
  });
  const place = { simc7: "0387536", name: "Krasienin", terc7: "0609112", number: "20" };
  const location = { ...saved, kind: "adres", voivodeship: { code: "06", name: "lubelskie" }, powiat: { code: "0609", name: "lubelski" },
    gmina: { terc7: "0609112", name: "Niemce", kind: 2 }, place, street: undefined, district: undefined, parcel: undefined,
    point: { lat: 51.39, lon: 22.56, role: "address", crs: "EPSG:4326" } };
  const { document } = createFakeDom();
  const part = id => document.getElementById("start-" + id);
  globalThis.window = { proj4: Object.assign(point => point, { defs() {} }) };
  t.after(() => { delete globalThis.window; });
  refused = true;
  const unmount = mountSharedStart(document.body, { location, setContext: value => contextStore.set(value) });
  await until(() => part("house").value === "20" && !part("submit").disabled);
  assert.match(part("map-caption").textContent, /Punkt adresowy .* zapisane położenie/);
  part("form").dispatch("submit");
  await until(() => /nie odpowiedziała/.test(part("status").textContent));
  refused = false;
  await until(() => !part("submit").disabled);
  part("form").dispatch("submit");
  await until(() => /nie potwierdził/.test(part("status").textContent));
  unmount();
  contextStore.clear?.();
});
