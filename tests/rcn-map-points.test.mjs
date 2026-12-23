import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { googleMapsUrl, groupByPoint, mountPointMenu, pointColors, recordPlace, similarItem } from "../app/js/modules/rcn/map-points.js";
import { createSimilarQueue } from "../app/js/location/similar-queue.js";

const row = (extra = {}) => ({ lat: 53.77, lon: 20.48, city: "Testowo", street: "ul. Przykładowa", number: "5A",
  address: "Testowo, ul. Przykładowa, 5A", price: 300000, date: "2026-03-05", ...extra });

test("transakcje z jednego miejsca tworzą jeden punkt o kolorach od najtańszej do najdroższej", () => {
  const groups = groupByPoint([row({ id: 1 }), row({ id: 2, lat: "53.7700001" }), row({ id: 3, lat: 53.771 })]);
  assert.deepEqual(groups.map(group => group.map(({ id }) => id)), [[1, 2], [3]]);
  const color = value => value == null ? "szary" : "c" + value;
  assert.equal(pointColors([9, 3, null], color),
    "conic-gradient(c3 0deg 120deg, c9 120deg 240deg, szary 240deg 360deg)");
  const many = pointColors(Array.from({ length: 40 }, (_, i) => i), color);
  assert.equal(many.match(/deg,|deg\)/g).length, 12);
  assert.match(many, /^conic-gradient\(c0 .*c39 330deg 360deg\)$/);
});

test("Google Maps dostaje pełny adres, a bez numeru budynku sam punkt", () => {
  const query = record => new URL(googleMapsUrl(record)).searchParams.get("query");
  assert.equal(query(row()), "ul. Przykładowa 5A, Testowo");
  assert.equal(query(row({ number: "" })), "53.77,20.48");
  assert.equal(recordPlace(row()), "Testowo, ul. Przykładowa 5A");
  assert.equal(recordPlace({ address: "", local_id: "998877_2.0001.1" }), "998877_2.0001.1");
  assert.deepEqual(similarItem(row(), "k"), { key: "k", point: [53.77, 20.48], title: "Testowo, ul. Przykładowa 5A",
    detail: "", price: "300000", date: "2026-03-05" });
  assert.equal(similarItem(row(), "k", "Alfa, dz. 1").title, "Alfa, dz. 1");
});

test("menu punktu pyta o transakcję tylko wtedy, gdy jest ich kilka", () => {
  const { document, window } = createFakeDom();
  document.defaultView = window;
  const calls = [];
  const menu = mountPointMenu(document.body, { signal: new AbortController().signal, label: ({ id }) => "nr " + id,
    onSkip: records => calls.push(["pomiń", ...records.map(({ id }) => id)]),
    onSimilar: records => calls.push(["dodaj", ...records.map(({ id }) => id)]) });
  const node = document.body.querySelector('[role="menu"]');
  const texts = () => node.children.map(({ textContent }) => textContent);
  const event = { clientX: 10, clientY: 10, preventDefault() {} };
  menu.open([row({ id: 1 })], event);
  assert.deepEqual(texts(), ["Pomiń w analizie", "Street View", "Pokaż na Google Maps", "Dodaj do rozkładu nieruchomości podobnych"]);
  assert.equal(node.children[1].target, "_blank");
  node.children[0].click();
  assert.equal(node.hidden, true);
  menu.open([row({ id: 1 }), row({ id: 2 })], event);
  node.children[3].click();
  assert.deepEqual(texts(), ["Wszystkie (2)", "nr 1", "nr 2"]);
  node.children[2].click();
  menu.open([row({ id: 1 }), row({ id: 2 })], event);
  node.children[0].click();
  node.children[0].click();
  assert.deepEqual(calls, [["pomiń", 1], ["dodaj", 2], ["pomiń", 1, 2]]);
});

test("kolejka czeka na otwarcie zakładki, nie powiela transakcji i znika po zmianie lokalizacji", () => {
  const queue = createSimilarQueue();
  assert.equal(queue.add([{ key: "a" }, { key: "b" }, { key: "a" }]), 2);
  assert.deepEqual(queue.take().map(({ key }) => key), ["a", "b"]);
  assert.deepEqual(queue.take(), []);
  let heard = 0;
  const stop = queue.subscribe(() => { heard += 1; });
  assert.equal(queue.add([{ key: "a" }]), 0);
  queue.release("a");
  assert.equal(queue.add([{ key: "a" }]), 1);
  assert.equal(heard, 1);
  queue.clear();
  assert.deepEqual(queue.take(), []);
  stop();
  queue.add([{ key: "b" }]);
  assert.equal(heard, 1);
});
