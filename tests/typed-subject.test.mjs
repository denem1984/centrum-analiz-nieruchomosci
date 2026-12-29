import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { offersModule } from "../app/js/modules/oferty/index.js";
import { clearTypedSubject, saveSubjectType, saveTypedSubject, subjectType, typedSubject } from "../app/js/location/typed-subject.js";
import { plainAddress, prepareRcnRecords } from "../app/js/modules/rcn/records.js";
import { mountParcelSearch } from "../app/js/modules/dzialki/search-ui.js";
import { getDzialkiState, resetDzialkiState, selectionsAtLocation } from "../app/js/modules/dzialki/state.js";

const place = (simc7, name) => ({ version: "2", source: "start", kind: "miejscowosc", match: "exact",
  voivodeship: { code: "28", name: "przykładowe" }, powiat: { code: "2801", name: "alfowy" },
  gmina: { terc7: "2801011", name: "Testowo", kind: 1 }, place: { simc7, name } });

test("dane wpisane w RCN dotyczą jednej lokalizacji i jednego rodzaju", () => {
  const first = place("9999901", "Testowo"), second = place("9999902", "Beta");
  saveTypedSubject(first, "mieszkanie", { value: "300000" });
  saveTypedSubject(first, "mieszkanie", { area: "56.2" });
  saveTypedSubject(first, null, { area: "1" });
  assert.deepEqual(typedSubject(first, "mieszkanie"), { value: "300000", area: "56.2" });
  assert.deepEqual(typedSubject(first, "dom"), {});
  assert.deepEqual(typedSubject(second, "mieszkanie"), {});
  saveTypedSubject(second, "dom", { value: "1" });
  assert.deepEqual(typedSubject(first, "mieszkanie"), {});
  clearTypedSubject();
  assert.deepEqual(typedSubject(second, "dom"), {});
  assert.deepEqual(typedSubject(null, "dom"), {});
});

function mountOffers(context) {
  const { document } = createFakeDom(), createElement = document.createElement;
  const fields = { location: "Testowo", propertyType: "mieszkanie", radius: "0", mode: "percent", area: "62", tolerance: "20" };
  document.createElement = tag => {
    const element = createElement(tag);
    element.classList = { toggle() {} };
    if (tag === "section") Object.defineProperty(element, "innerHTML", { set(template) {
      for (const [, kind, name] of template.matchAll(/<([a-z]+)[^<>]*\bdata-part="([A-Za-z]+)"/g)) {
        const child = document.createElement(kind === "section" ? "div" : kind);
        child.dataset.part = name;
        child.value = fields[name] ?? "";
        element.append(child);
      }
    } });
    return element;
  };
  const view = document.getElementById("module-view");
  const stop = offersModule.mount(view, context);
  const part = name => view.querySelector(`[data-part="${name}"]`);
  return { stop, part, async search() {
    part("form").dispatch("submit");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(part("results").hidden, false, part("status").textContent);
  } };
}

test("Oferty biorą z RCN wartość i powierzchnię tylko do pól niezmienionych ręcznie", async () => {
  const location = place("9999901", "Testowo");
  saveTypedSubject(location, "mieszkanie", { value: "300000", area: "56.2" });
  const { stop, part, search } = mountOffers({ ofertyDemo: true, location });
  const pick = type => { part("propertyType").value = type; part("propertyType").dispatch("change"); };
  const subject = () => [part("myPrice").value, part("myArea").value];
  try {
    assert.equal(part("area").value, "56.2");
    pick("dom");
    assert.equal(part("area").value, "62");
    pick("mieszkanie");
    part("location").value = "Olsztyn";
    await search();
    assert.deepEqual(subject(), ["300000", "56.2"]);
    saveTypedSubject(location, "mieszkanie", { area: "57" });
    assert.deepEqual([part("area").value, ...subject()], ["57", "300000", "57"], "zmiana w RCN przechodzi do otwartych Ofert");
    saveTypedSubject(location, "mieszkanie", { area: "56.2" });
    part("myPrice").value = "310000";
    part("myPrice").dispatch("input");
    pick("dom");
    assert.deepEqual(subject(), ["310000", "56.2"], "poprzedni wynik zachowuje dane do nowego wyszukiwania");
    await search();
    assert.deepEqual(subject(), ["310000", ""], "powierzchnia mieszkania nie przechodzi na dom");
  } finally {
    stop();
    clearTypedSubject();
  }
});

test("rodzaj w Ofertach idzie za analizą RCN, dopóki nie zostanie wybrany ręcznie", async () => {
  const location = place("9999901", "Testowo"), other = place("9999902", "Beta");
  saveSubjectType(location, "dom");
  saveTypedSubject(location, "dom", { value: "480000", area: "103.46" });
  assert.deepEqual([subjectType(location), subjectType(other), subjectType(null)], ["dom", null, null]);
  saveSubjectType(location, null);
  assert.equal(subjectType(location), "dom", "rodzaj bez odpowiednika w Ofertach niczego nie zmienia");
  const { stop, part, search } = mountOffers({ ofertyDemo: true, location });
  const form = () => ["propertyType", "mode", "area"].map(name => part(name).value);
  try {
    assert.deepEqual(form(), ["dom", "none", "103.46"]);
    part("location").value = "Olsztyn";
    await search();
    assert.deepEqual([part("myPrice").value, part("myArea").value], ["480000", "103.46"]);
    saveSubjectType(location, "mieszkanie");
    assert.deepEqual(form(), ["mieszkanie", "percent", "62"], "zmiana w RCN przechodzi do otwartych Ofert");
    assert.equal(part("myArea").value, "103.46", "wynik wyszukiwania domów zostaje bez zmian");
    part("propertyType").value = "działka";
    part("propertyType").dispatch("change");
    saveSubjectType(location, "dom");
    assert.equal(part("propertyType").value, "działka", "rodzaj wybrany ręcznie zostaje");
    clearTypedSubject();
    assert.equal(subjectType(location), null);
  } finally {
    stop();
    clearTypedSubject();
  }
});

test("adresy zapisane wielkimi literami dostają zwykły zapis", () => {
  const plain = (city, street, number = "5") => {
    const row = plainAddress({ city, street, address: city + ", ul. " + street + " " + number });
    return row && [row.city, row.street, row.address];
  };
  for (const [street, expected, number] of [
    ["JULIUSZA SŁOWACKIEGO", "Juliusza Słowackiego", "12A"], ["JANA PAWŁA II", "Jana Pawła II"], ["MIESZKA I", "Mieszka I"],
    ["KS. DR. B. DOMAŃSKIEGO", "ks. dr. B. Domańskiego"], ["1000-LECIA", "1000-lecia"], ["XV-LECIA", "XV-lecia"],
    ["NAD JEZIOREM", "Nad Jeziorem"], ["ADAMA I EWY", "Adama i Ewy"], ["I ARMII WP", "I Armii WP"], ["1 MAJA", "1 Maja"],
    ["AK", "AK"], ["BIELSKO-BIALSKA", "Bielsko-Bialska"], ["ALEJA PIASTA", "Aleja Piasta"],
  ]) assert.deepEqual(plain("ZŁOTÓW", street, number), ["Złotów", expected, "Złotów, ul. " + expected + " " + (number ?? "5")]);
  assert.deepEqual(plain("Łódź", "PIOTRKOWSKA"), ["Łódź", "Piotrkowska", "Łódź, ul. Piotrkowska 5"]);
  assert.equal(plain("Kraków", "PCK"), null, "skrót w powiecie ze zwykłym zapisem zostaje");
  assert.equal(plainAddress({ city: "ALFA", address: "289977_6.0001.12/3.1_BUD.2_LOK" }).address, "289977_6.0001.12/3.1_BUD.2_LOK");
  assert.equal(plainAddress({}), null);
  const [row] = prepareRcnRecords([{ city: "ALFA", street: "POLNA", number: "1B", address: "ALFA, ul. POLNA 1B", price: 1 }], "lokale");
  assert.deepEqual([row.city, row.street, row.number, row.address], ["Alfa", "Polna", "1B", "Alfa, ul. Polna 1B"]);
});

test("działka pod adresem trafia do panelu i zostaje po powrocie, a po zmianie adresu znika", async t => {
  resetDzialkiState();
  const { document } = createFakeDom(), previous = globalThis.document;
  globalThis.document = document;
  t.after(() => { globalThis.document = previous; if (previous === undefined) delete globalThis.document; resetDzialkiState(); });
  const location = { ...place("9999901", "Testowo"), kind: "adres", point: { lat: 53.2, lon: 16.9, role: "address" } };
  const id = "289977_1.0001.AR_2.12/3", egib = { area: "853 m²", group: "7", classUse: [] };
  let found = { parcel: { id, number: "12/3" }, geometry: { type: "Polygon", coordinates: [] }, egib };
  const saved = [];
  const mount = at => {
    const target = document.createElement("main");
    document.body.append(target);
    const stop = mountParcelSearch(target, { sharedSearch: true, location: at, api: {}, selectAddressParcel: async () => found, onEgib: item => saved.push(item) });
    return { stop() { stop(); target.remove?.(); document.body.children = document.body.children.filter(item => item !== target); },
      text: name => target.querySelector("#" + name).textContent, click: () => target.querySelector("#dzialki-select-address-parcel").click() };
  };
  let panel = mount(location);
  assert.match(panel.text("dzialki-parcel-report"), /Nie wybrano działki/);
  found = undefined;
  panel.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(getDzialkiState().selectedParcel, null, "nieudany odczyt niczego nie wybiera");
  found = { parcel: { id, number: "12/3" }, geometry: { type: "Polygon", coordinates: [] }, egib };
  panel.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(panel.text("dzialki-parcel-report"), /Powiatalfowy.*Obręb0001NumerAR_2\.12\/3.*853 m²/);
  assert.equal(getDzialkiState().selectedParcel.parcel.id, id);
  assert.equal(saved.length, 1);
  panel.stop();

  panel = mount(location);
  assert.match(panel.text("dzialki-parcel-report"), /853 m²/);
  assert.match(panel.text("dzialki-search-status"), /Zaznaczono działkę/);
  panel.stop();

  panel = mount({ ...location, point: { ...location.point, lat: 53.3 } });
  assert.equal(getDzialkiState().selectedParcel, null);
  panel.stop();
});

test("obrys działki ze Startu znika po zmianie lokalizacji, a działki wskazane ręcznie zostają", () => {
  const point = { lat: 53.2, lon: 16.9, role: "address" };
  const items = [{ parcel: { id: "adres" }, addressPoint: point }, { parcel: { id: "start" }, fromSharedParcel: true }, { parcel: { id: "reczna" } }, { parcel: { id: "obok" }, fromSharedParcel: false }];
  const kept = location => selectionsAtLocation(items, location).map(item => item.parcel.id);
  assert.deepEqual(kept({ point }), ["adres", "reczna", "obok"]);
  assert.deepEqual(kept({ point: { ...point, lat: 53.3 } }), ["reczna", "obok"]);
  assert.deepEqual(kept({ parcel: { id: "start" } }), ["start", "reczna", "obok"]);
  assert.deepEqual(kept({}), ["reczna", "obok"]);
  assert.deepEqual(selectionsAtLocation(undefined, null), []);
});
