import test from "node:test";
import assert from "node:assert/strict";
import { amronDate, locateAll, locateAmron, parseAmron } from "../app/js/modules/podobne/amron.js";

const headers = ["Typ nieruchomości", "Data transakcji/wyceny", "Cena/wartość", "TERYT", "Miejscowość", "Ulica", "Numer budynku", "Powierzchnia użytkowa lokalu [m²]"];
const book = (rows, name = "Dane podstawowe") => ({
  read: () => ({ SheetNames: ["Inny", name], Sheets: { Inny: [["x"]], [name]: rows } }),
  utils: { sheet_to_json: sheet => sheet },
});
const row = ["LM - Lokal mieszkalny", 46293, 500000, "9901011/0000001/00002", "Testowo", "PRZYKŁADOWA", "D 1", "57.68"];

test("AMRON czyta wskazany arkusz po nagłówkach, niezależnie od kolejności kolumn", () => {
  const [item] = parseAmron(book([[...headers].reverse(), [...row].reverse()]), new ArrayBuffer(0), "LM");
  assert.deepEqual([item.terc, item.simc, item.ulic, item.number, item.price, item.date, item.area],
    ["9901011", "0000001", "00002", "D 1", "500000", "2026-09-28", "57,68 m²"]);
  assert.equal(amronDate("5.01.2026"), "2026-01-05");
  assert.equal(amronDate(""), "");
});

test("AMRON odrzuca inny typ i obcy plik, a dwa takie same wiersze rozróżnia", () => {
  assert.throws(() => parseAmron(book([headers, row]), new ArrayBuffer(0), "GNZ"), /W pliku jest: LM/);
  assert.throws(() => parseAmron(book([["A", "B"], [1, 2]]), new ArrayBuffer(0), "LM"), /Brakuje kolumn/);
  assert.throws(() => parseAmron(book([headers]), new ArrayBuffer(0), "LM"), /nie zawiera/);
  const items = parseAmron(book([headers, row, row]), new ArrayBuffer(0), "LM");
  assert.equal(new Set(items.map(({ key }) => key)).size, 2);
});

test("adres AMRON z kodem dzielnicy jest szukany w całym mieście", async () => {
  const city = ["0000009", "Testowo", "9901011", "miasto", "0000009"], asked = [];
  const client = {
    places: async () => [["0000001", "Testowo-Alfa", "9901029", "delegatura", "0000001"], city],
    streets: async (_, simc) => { asked.push(simc); return [["00002", "ul. Przykładowa"]]; },
    address: async place => { asked.push(place.simc7); return { lat: 53, lon: 20 }; },
  };
  const [item] = parseAmron(book([headers, row]), new ArrayBuffer(0), "LM");
  assert.equal((await locateAmron(client, item)).title, "Testowo, Przykładowa D 1");
  assert.deepEqual(asked, [city[0], city[0]]);
});

test("położenie AMRON schodzi od adresu przez ulicę do miejscowości", async () => {
  const client = answer => ({
    calls: [],
    places: async () => [["0000001", "Testowo", "9901011"]],
    streets: async () => [["00002", "ul. Przykładowa"]],
    async address(place, street) { assert.equal(place.terc7, "9901011"); this.calls.push(street?.number ? "adres" : street ? "ulica" : "miejscowość"); return answer(street); },
  });
  const [item] = parseAmron(book([headers, row]), new ArrayBuffer(0), "LM");
  const point = { lat: 53, lon: 20 };
  const exact = await locateAmron(client(() => point), item);
  assert.equal(exact.title, "Testowo, Przykładowa D 1");
  assert.equal(exact.detail, "57,68 m²");
  const street = client(target => target?.number ? null : point);
  assert.match((await locateAmron(street, item)).detail, /orientacyjny ulicy/);
  assert.deepEqual(street.calls, ["adres", "ulica"]);
  const land = { ...item, ulic: "", street: "", number: "" };
  assert.match((await locateAmron(client(() => point), land)).detail, /orientacyjny miejscowości/);
  await assert.rejects(locateAmron(client(() => null), item), /Brak położenia/);
  await assert.rejects(locateAmron(client(() => point), { ...item, simc: "9999999" }), /miejscowości/);
});

test("po odmowie usługi adresowej AMRON czeka i pyta tylko o brakujące pozycje", async () => {
  const items = Array.from({ length: 20 }, (_, index) => index), asked = [], found = [], missing = [], waits = [];
  let refused = true;
  await locateAll(items, async item => {
    asked.push(item);
    if (item === 1) throw Object.assign(new Error("Brak"), { notFound: true });
    if (refused && item > 2) throw new TypeError("Failed to fetch");
    return item;
  }, {
    signal: new AbortController().signal, onFound: item => found.push(item), onMissing: (item, error) => missing.push([item, error?.message]),
    onWait: count => waits.push(count), pause: async () => {
      assert.ok(asked.length < 15, "po serii odmów nie pyta o wszystkie pozostałe");
      refused = false;
    },
  });
  assert.deepEqual(found.sort((a, b) => a - b), items.filter(item => item !== 1));
  assert.deepEqual(missing, [[1, "Brak"]]);
  assert.deepEqual(waits, [17]);
  assert.equal(asked.filter(item => item === 1).length, 1, "nieistniejący adres nie jest ponawiany");
});

test("trwała awaria usługi adresowej kończy AMRON po trzech próbach", async () => {
  const missing = [];
  let pauses = 0;
  await locateAll([1, 2], async () => { throw new TypeError("Failed to fetch"); }, {
    signal: new AbortController().signal, onFound: assert.fail, onMissing: (item, error) => missing.push([item, error]), onWait() {}, pause: async () => { pauses += 1; },
  });
  assert.equal(pauses, 2);
  assert.deepEqual(missing.sort(), [[1, null], [2, null]]);
});
