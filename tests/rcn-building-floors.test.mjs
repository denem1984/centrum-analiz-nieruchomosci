import test from "node:test";
import assert from "node:assert/strict";
import { createFloorsQueue, parseTopoFloors, transactionHouse, waitForFloors } from "../app/js/modules/rcn/building-floors.js";
import { applyBuiltUnit } from "../app/js/modules/rcn/built-unit.js";

const parcel = "0\n286201_1.0001.12/3|SRID=2180;POLYGON((1000 2000,1050 2000,1050 2050,1000 2050,1000 2000))";
// Prostokąt o wschodnim początku x, północnym y i bokach w metrach; odpowiedź podaje północ przed wschodem.
const building = (type, x, y, width, height, floors = "") => `<ms:budynki gml:id="b"><ms:geom><gml:Polygon gml:id="p"><gml:exterior><gml:LinearRing>
  <gml:posList srsDimension="2">${[[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]].map(([e, n]) => n + " " + e).join(" ")}</gml:posList>
  </gml:LinearRing></gml:exterior></gml:Polygon></ms:geom><ms:RODZAJ>${type}</ms:RODZAJ><ms:KONDYGNACJE_NADZIEMNE>${floors}</ms:KONDYGNACJE_NADZIEMNE></ms:budynki>`;
const topo = floors => `<tr><td>liczbaKondygnacji</td><td>${floors}</td></tr><tr><td>PowodbrakuwartosciwpoluliczbaKondygnacji</td><td>Null</td></tr>`;
const row = (area, count = 1) => ({ transaction_id: "T", local_id: "286201_1.0001.12/3", building_count: count, building_footprint_count: count, building_footprint_area: area });
const run = async (record, buildings, floors) => {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(new URL(url));
    return new Response(url.includes("uldk") ? parcel : url.includes("EGIB") ? "<wfs:FeatureCollection>" + buildings.join("") + "</wfs:FeatureCollection>" : topo(floors));
  };
  const house = await transactionHouse(record, { fetchImpl, locate: ([x, y]) => ({ lat: y, lon: x }) });
  return { house, floors: house.floors, urls };
};

test("kondygnacje domu pochodzą z BDOT10k, gdy ewidencja ich nie podaje", async () => {
  const neighbour = building("m", 1060, 2010, 10, 10);
  const { floors, urls } = await run(row(100), [building("m", 1010, 2010, 10, 10), neighbour], 2);
  assert.equal(floors, 2);
  assert.equal(urls.length, 3);
  assert.equal(urls[1].searchParams.get("BBOX"), "2000.0,1000.0,2050.0,1050.0,urn:ogc:def:crs:EPSG::2180");
  assert.equal(urls[2].searchParams.get("BBOX"), "2010.00,1010.00,2020.00,1020.00");
});

test("ewidencja ma pierwszeństwo, a brak kondygnacji garażu nie jest zastępowany jedynką", async () => {
  const { floors, urls } = await run(row(125, 2), [building("m", 1010, 2010, 10, 10, "3"), building("t", 1030, 2010, 5, 5, "1")], 9);
  assert.equal(floors, 2.6);
  assert.equal(urls.length, 2);
  assert.equal((await run(row(125, 2), [building("m", 1010, 2010, 10, 10, "3"), building("t", 1030, 2010, 5, 5)], "Null")).floors, null);
});

test("niezgodna powierzchnia lub brak liczby zostawia puste pole", async () => {
  assert.equal((await run(row(140), [building("m", 1010, 2010, 10, 10)], 2)).floors, null);
  assert.equal((await run(row(100), [building("m", 1010, 2010, 10, 10)], "Null")).floors, null);
  assert.equal((await run(row(100), [], 2)).floors, null);
  assert.equal(parseTopoFloors("<td>PowodbrakuwartosciwpoluliczbaKondygnacji</td><td>4</td>"), null);
});

test("dom na granicy działek jest dobierany po powierzchni i liczbie budynków", async () => {
  const own = building("m", 1010, 2010, 10, 10), across = building("m", 1044, 2010, 20, 5), next = building("m", 1050, 2030, 10, 10);
  assert.equal((await run(row(100), [across, next], 2)).floors, 2);
  assert.equal((await run(row(200, 2), [own, across, next], 2)).floors, 2);
  assert.equal((await run(row(100), [next], 2)).floors, null);
  assert.equal((await run(row(200, 1), [own, across], 2)).floors, null);
  assert.equal((await run(row(100), [across, building("m", 1044, 2020, 20, 5)], 2)).floors, null);
});

const homeWith = (types, area, count) => ({ ...row(area, count), building_types: types, lat: 1, lon: 1 });

test("przy domu z garażem liczy się tylko dom", async () => {
  const house = building("m", 1010, 2010, 10, 10, "2"), garage = building("t", 1030, 2010, 5, 5, "1");
  const both = homeWith("mieszkalny, transportu i łączności", 125, 2);
  assert.deepEqual((await run(both, [house, garage], 9)).house, { footprint: 100, floors: 2 });
  // Zmieniony garaż nie przeszkadza, dopóki na działce jest jeden dom mieszczący się w powierzchni z aktu.
  assert.equal((await run(both, [house], 9)).house.footprint, 100);
  assert.equal((await run(both, [house, building("m", 1025, 2030, 8, 8, "2")], 9)).house.footprint, null);
  assert.equal((await run(both, [building("m", 1010, 2010, 20, 10, "2")], 9)).house.footprint, null);
  assert.equal((await run(both, [garage], 9)).house.footprint, null);
  // Budynki usługowe bez domu liczą się w całości.
  assert.equal((await run(homeWith("biurowy, transportu i łączności", 125, 2), [building("b", 1010, 2010, 10, 10, "2"), garage], 9)).house.footprint, 125);
});

test("brakująca zabudowa i położenie pochodzą z ewidencji", async () => {
  const house = building("m", 1010, 2010, 10, 10, "2"), shed = building("g", 1030, 2010, 5, 5, "1");
  const empty = (types, count) => ({ ...row(null, count), building_footprint_count: 0, building_types: types, lat: null, lon: null });
  assert.deepEqual((await run(empty("mieszkalny", 1), [house], 9)).house, { lat: 2015, lon: 1015, footprint: 100, floors: 2 });
  assert.equal((await run(empty("gospodarczy, mieszkalny", 2), [house, shed], 9)).house.footprint, 100);
  assert.equal((await run(empty("mieszkalny", 1), [shed], 9)).house.footprint, null);
  assert.deepEqual((await run(empty("mieszkalny", 1), [], 9)).house, { lat: 2025, lon: 1025, footprint: null, floors: null });
  assert.equal((await run(empty("mieszkalny", 1), [house, building("m", 1030, 2030, 10, 10)], 9)).house.footprint, null);
});

test("błąd usługi jest zgłaszany po jednej ponownej próbie", async () => {
  let calls = 0;
  await assert.rejects(transactionHouse(row(100), { fetchImpl: async () => { calls++; return new Response("", { status: 503 }); } }));
  assert.equal(calls, 2);
});

test("ręczny wpis ma pierwszeństwo przed pobraną liczbą, a bez danych pole zostaje puste", () => {
  const source = { ...row(100), price: 500_000 };
  const floors = options => applyBuiltUnit([source], "converted", options)[0].building_floors;
  const found = new Map([["T", { floors: 2 }]]);
  assert.equal(floors({ found, floors: new Map([["T", 3]]) }), 3);
  assert.equal(floors({ found }), 2);
  assert.equal(floors({ found: new Map([["T", null]]) }), null);
  assert.equal(applyBuiltUnit([source], "footprint", { found })[0].rate_reason, "multi_storey");
});

const queue = (load, options = {}) => new Promise(resolve => {
  const created = createFloorsQueue({ keyOf: ({ id }) => id, load, onDone: () => resolve(created), ...options });
  options.start?.(created);
});
const items = Array.from({ length: 12 }, (_, id) => ({ id }));

test("kolejka sprawdza najwyżej cztery transakcje naraz i każdą tylko raz", async () => {
  let active = 0, most = 0, calls = 0;
  const load = async ({ id }) => {
    calls++;
    most = Math.max(most, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    return id % 2 ? 2 : null;
  };
  const done = await queue(load, { start: created => { created.set(items); created.set([...items, items[0]]); } });
  assert.deepEqual([most, calls, done.found.size, done.running], [4, 12, 12, false]);
  assert.ok(items.every(({ id }) => done.known(id)));
});

test("kolejka zatrzymuje się po serii błędów i rusza po nowym wyszukiwaniu", async () => {
  let calls = 0;
  const done = await queue(async () => { calls++; throw new Error("503"); }, { parallel: 1, maxErrors: 3, maxRetries: 0, start: created => created.set(items) });
  assert.deepEqual([calls, done.stopped], [3, true]);
  done.set(items);
  assert.equal(done.running, false);
  done.retry();
  assert.equal(done.stopped, false);
  assert.equal(done.known(0), false);
});

const until = async check => { for (let i = 0; i < 400 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 2)); assert.ok(check()); };

test("po awarii kolejka sama ponawia tylko brakujące transakcje", async () => {
  let down = true, done = 0;
  const calls = [];
  const load = async ({ id }) => { calls.push(id); if (down && id > 1) throw new Error("503"); return 2; };
  const created = createFloorsQueue({ keyOf: ({ id }) => id, load, onDone: () => done++, parallel: 1, maxErrors: 3, retryMs: 20 });
  created.set(items);
  await until(() => created.stopped);
  await until(() => created.retrying);
  assert.deepEqual([calls, done], [[0, 1, 2, 3, 4], 1]);
  down = false;
  await until(() => created.found.size === items.length && !created.running);
  assert.deepEqual([calls.slice(5), created.stopped, created.retrying, done], [[2, 3, 4, 5, 6, 7, 8, 9, 10, 11], false, false, 2]);
});

test("raport czeka na kondygnacje, ale nie na niedziałającą usługę ani nieaktualne dane", async () => {
  const load = async () => { await new Promise(resolve => setTimeout(resolve, 3)); return 2; };
  const make = extra => createFloorsQueue({ keyOf: ({ id }) => id, load, ...extra });
  const options = { stepMs: 2 };
  let messages = 0;
  const working = make();
  assert.equal(await waitForFloors(working, options), false);
  working.set(items);
  assert.equal(await waitForFloors(working, { ...options, onWait: () => messages++ }), true);
  assert.deepEqual([working.found.size, working.running, messages > 0], [12, false, true]);

  const broken = make({ load: async () => { throw new Error("503"); }, maxErrors: 2, maxRetries: 0 });
  broken.set(items);
  await waitForFloors(broken, options);
  assert.equal(broken.stopped, true);

  const changed = make();
  changed.set(items);
  assert.equal(await waitForFloors(changed, { ...options, isCurrent: () => false }), null);
  assert.equal(await waitForFloors(changed, { ...options, needed: () => false }), false);
});

test("ponawianie kończy się po ustalonej liczbie prób, a nowe wyszukiwanie, pusta lista i zamknięcie je przerywają", async () => {
  let calls = 0, done = 0;
  const load = async () => { calls++; throw new Error("503"); };
  const make = extra => createFloorsQueue({ keyOf: ({ id }) => id, load, onDone: () => done++, parallel: 1, maxErrors: 2, retryMs: 5, maxRetries: 3, ...extra });
  const created = make();
  created.set(items);
  await until(() => calls === 8 && !created.running);
  await new Promise(resolve => setTimeout(resolve, 30));
  // Pierwsza próba i trzy ponowienia po dwa błędy; tabela odświeża się tylko raz.
  assert.deepEqual([calls, done, created.stopped, created.retrying], [8, 1, true, false]);

  const controller = new AbortController();
  const slow = { retryMs: 60_000, signal: controller.signal };
  const [first, second, third] = [make(slow), make(slow), make(slow)];
  for (const each of [first, second, third]) each.set(items);
  await until(() => [first, second, third].every(each => each.retrying));
  first.set([]);
  second.retry();
  assert.deepEqual([first.retrying, second.retrying, third.retrying], [false, false, true]);
  // Powrót do jednostki po przerwie znów planuje próbę.
  first.set(items);
  assert.equal(first.retrying, true);
  controller.abort();
  assert.deepEqual([first.retrying, third.retrying], [false, false]);
});
