import test from "node:test";
import assert from "node:assert/strict";
import { drawingFailed, grownBox, installMpzpTileFallback } from "../app/js/modules/dzialki/mpzp-tiles.js";

test("większy obszar otacza kafelek z każdej strony", () => {
  assert.deepEqual(grownBox([0, 100, 200, 300], 0.01), [-2, 98, 202, 302]);
  assert.deepEqual(grownBox([1, 2, 3, 4], 0), [1, 2, 3, 4]);
});

test("ponawiany jest błąd rysowania, a nie odmowa", () => {
  assert.equal(drawingFailed(502, '{"error":"Mapa miejska zwróciła HTTP 500."}'), true);
  assert.equal(drawingFailed(500, ""), true);
  assert.equal(drawingFailed(502, '{"error":"Mapa miejska zwróciła HTTP 403."}'), false);
  assert.equal(drawingFailed(429, ""), false);
  assert.equal(drawingFailed(404, ""), false);
});

test("po błędzie serwera gminy kafelek pyta raz o większy obszar i przycina obraz", async t => {
  const size = 4, half = 611.5, x = 1685895, y = 7107420;
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async blob => ({ width: size, height: size, name: await blob.text(), close() {} });
  t.after(() => { globalThis.createImageBitmap = original; });
  const drawn = [];
  const document = { createElement: () => {
    const canvas = { dataset: {} };
    canvas.getContext = () => ({ clearRect() {}, getImageData: () => ({ data: new Uint8ClampedArray(size * size * 4) }),
      drawImage: (source, ...rest) => { drawn.push([source.name ?? "przycięty", ...rest]); } });
    return canvas;
  } };
  const asked = [];
  const layer = { options: { tileSize: size }, on() {}, getTileUrl: () => "https://krajowa.example.com/wms?request=GetMap&width=4&height=4&bbox=" + [x - half, y - half, x + half, y + half] };
  installMpzpTileFallback(layer, { document, fetchImpl: async address => {
    const url = new URL(address);
    if (url.hostname === "krajowa.example.com") return new Response("krajowy");
    if (url.pathname.endsWith("/query")) return Response.json({ features: [{ attributes: { teryt: "3204044" } }] });
    if (url.pathname.includes("/eziudp/")) return Response.json({ data: [{ teryt: "320404_4", zbior: "MPZP", uslugi: { przegladania: ["https://voxly.pl/geoserver/wms"] } }] });
    if (url.searchParams.get("request") !== "GetMap") throw new Error("nieoczekiwane zapytanie " + address);
    asked.push(url.searchParams.get("bbox").split(",").map(Number));
    return asked.length === 1 ? Response.json({ error: "Mapa miejska zwróciła HTTP 500." }, { status: 502 }) : new Response("gminny");
  } });
  const tile = await new Promise((resolve, reject) => layer.createTile({ z: 17 }, (error, el) => error ? reject(error) : resolve(el)));
  assert.equal(asked.length, 2);
  assert.ok(asked[1][0] < asked[0][0] && asked[1][3] > asked[0][3]);
  assert.equal(tile.dataset.mpzpPartial, "false");
  assert.equal(tile.dataset.mpzpSource, "WMS gminny");
  const bitmaps = drawn.filter(call => call[0] !== "przycięty");
  assert.deepEqual(bitmaps.map(call => call[0]), ["krajowy", "gminny"]);
  assert.ok(Math.abs(bitmaps[1][1] - size * 0.01 / 1.02) < 1e-9);
});

test("miasto z kompletnym rysunkiem jest pytane pierwsze, a usługa krajowa dopiero po błędzie lub ciszy", async t => {
  const size = 4, half = 611.5, x = 1897000, y = 6636000;
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async blob => ({ width: size, height: size, name: await blob.text(), close() {} });
  t.after(() => { globalThis.createImageBitmap = original; });
  const read = async ({ teryt = ["0264011"], city, national = () => new Response("krajowy"), full = false, onAsked = () => {} }) => {
    const asked = [], painted = [];
    const document = { createElement: () => {
      const canvas = { dataset: {}, inside: [] };
      canvas.getContext = () => ({ clearRect() {}, getImageData: () => ({ data: new Uint8ClampedArray(size * size * 4).fill(full && canvas.inside.length ? 255 : 0) }),
        drawImage: source => { canvas.inside.push(...(source.name ? [source.name] : source.inside)); } });
      return canvas;
    } };
    const layer = { options: { tileSize: size }, on() {}, getTileUrl: () => "https://krajowa.example.com/wms?request=GetMap&width=4&height=4&bbox=" + [x - half, y - half, x + half, y + half] };
    installMpzpTileFallback(layer, { document, fetchImpl: async (address, { signal } = {}) => {
      const url = new URL(address);
      if (url.pathname.endsWith("/query")) return Response.json({ features: teryt.map(code => ({ attributes: { teryt: code } })) });
      const name = url.hostname === "krajowa.example.com" ? "kraj" : "miasto";
      asked.push(name);
      onAsked(name);
      return name === "kraj" ? national(signal) : city(signal);
    } });
    const { error, tile } = await new Promise(resolve => layer.createTile({ z: 17 }, (error, tile) => resolve({ error, tile })));
    painted.push(...tile.inside);
    return { asked, painted, error: Boolean(error), source: tile.dataset.mpzpSource, partial: tile.dataset.mpzpPartial, issue: tile.dataset.mpzpIssue };
  };
  const drawing = () => new Response("miejski");
  assert.deepEqual(await read({ city: drawing }), { asked: ["miasto"], painted: ["miejski"], error: false, source: "WMS gminny", partial: "false", issue: "" });
  const refused = () => new Response(null, { status: 403 });
  assert.deepEqual(await read({ city: refused }), { asked: ["miasto", "kraj"], painted: ["krajowy"], error: false, source: "KIMPZP", partial: "true", issue: "WMS gminny (TERYT: 026401)" });
  assert.deepEqual(await read({ city: refused, full: true }), { asked: ["miasto", "kraj"], painted: ["krajowy"], error: false, source: "KIMPZP", partial: "false", issue: "" });
  assert.equal((await read({ city: refused, national: refused })).error, true);
  assert.deepEqual((await read({ teryt: ["1465011"], city: drawing })).asked, ["kraj", "miasto"], "w Warszawie usługa krajowa ma linie, których miasto nie podaje");

  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pause = () => new Promise(resolve => setImmediate(resolve));
  const silent = signal => new Promise((resolve, reject) => { signal.addEventListener("abort", () => reject(signal.reason)); });
  const waiting = async settings => {
    let reached;
    const cityAsked = new Promise(resolve => { reached = resolve; });
    const result = read({ ...settings, onAsked: name => { if (name === "miasto") reached(); } });
    await cityAsked;
    await pause();
    t.mock.timers.tick(3000);
    return result;
  };
  assert.deepEqual(await waiting({ city: silent, full: true }), { asked: ["miasto", "kraj"], painted: ["krajowy"], error: false, source: "KIMPZP", partial: "false", issue: "" });
  let answer;
  const late = () => new Promise(resolve => { answer = resolve; });
  assert.deepEqual(await waiting({ city: late, national: signal => { answer(drawing()); return silent(signal); } }),
    { asked: ["miasto", "kraj"], painted: ["miejski"], error: false, source: "WMS gminny", partial: "false", issue: "" }, "spóźniony rysunek miasta kończy czekanie na usługę krajową");
});

test("gmina jest pytana razem z usługą krajową, a jej rysunek widać od razu", async t => {
  const size = 4, half = 611.5, x = 1685895, y = 7107420;
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async blob => ({ width: size, height: size, name: await blob.text(), close() {} });
  t.after(() => { globalThis.createImageBitmap = original; });
  // Kafelek pamięta nazwy obrazów od spodu do wierzchu; „pełny” nie ma pustych miejsc.
  const open = ({ endpoint, municipal = () => new Response("gminny") }) => {
    const asked = [];
    const document = { createElement: () => {
      const canvas = { dataset: {}, inside: [] };
      canvas.getContext = () => ({ clearRect() { canvas.inside = []; },
        getImageData: () => ({ data: new Uint8ClampedArray(size * size * 4).fill(canvas.inside.includes("pełny") ? 255 : 0).fill(canvas.inside.length ? 255 : 0, 0, 4) }),
        drawImage: source => { canvas.inside.push(...(source.name ? [source.name] : source.inside)); } });
      return canvas;
    } };
    const layer = { options: { tileSize: size }, on() {}, getTileUrl: () => "https://krajowa.example.com/wms?request=GetMap&width=4&height=4&bbox=" + [x - half, y - half, x + half, y + half] };
    let national;
    installMpzpTileFallback(layer, { document, fetchImpl: async (address, { signal } = {}) => {
      const url = new URL(address);
      if (url.pathname.endsWith("/query")) return Response.json({ features: [{ attributes: { teryt: "3204044" } }] });
      if (url.pathname.includes("/eziudp/")) return Response.json({ data: [{ teryt: "320404_4", zbior: "MPZP", uslugi: { przegladania: [endpoint] } }] });
      if (url.hostname === "krajowa.example.com") {
        asked.push("kraj");
        return new Promise((resolve, reject) => { national = name => name ? resolve(new Response(name)) : reject(new Error("awaria")); });
      }
      asked.push("gmina");
      return municipal(signal);
    } });
    let tile;
    const ready = new Promise(resolve => { tile = layer.createTile({ z: 17 }, error => resolve(error)); });
    return { asked, tile, ready, answer: name => national(name) };
  };
  const pause = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
  const own = "https://voxly.pl/geoserver/wms";

  let map = open({ endpoint: own });
  await pause();
  assert.deepEqual([map.asked, map.tile.inside, map.tile.dataset.mpzpEarly, map.tile.dataset.tileState, map.tile.dataset.mpzpSource],
    [["kraj", "gmina"], ["gminny"], "true", "loading", "WMS gminny"], "rysunek gminy widać, ale raport czeka na komplet");
  map.answer("krajowy");
  assert.equal(await map.ready, null);
  assert.deepEqual([map.tile.inside, map.tile.dataset.tileState, map.tile.dataset.mpzpSource, map.tile.dataset.mpzpPartial], [["gminny", "krajowy"], "loaded", "KIMPZP + WMS gminny", "false"]);

  map = open({ endpoint: own });
  await pause();
  map.answer(null);
  assert.equal(await map.ready, null, "awaria usługi krajowej nie zabiera rysunku gminy");
  assert.deepEqual([map.tile.inside, map.tile.dataset.mpzpSource], [["gminny"], "WMS gminny"]);

  let stopped = false;
  map = open({ endpoint: own, municipal: signal => new Promise((resolve, reject) => { signal.addEventListener("abort", () => { stopped = true; reject(signal.reason); }); }) });
  await pause();
  map.answer("pełny");
  assert.equal(await map.ready, null);
  assert.deepEqual([map.tile.inside, map.tile.dataset.mpzpSource, map.tile.dataset.mpzpPartial, stopped], [["pełny"], "KIMPZP", "false", true], "pełny rysunek krajowy przerywa czekanie na gminę");

  for (const [name, asked] of [["krajowy", true], ["pełny", false]]) {
    map = open({ endpoint: "https://vmpzp.igeomap.pl/cgi-bin/plany/320404", municipal: () => new Response("<WMS_Capabilities/>") });
    await pause();
    assert.deepEqual(map.asked, ["kraj"], "iGeoMap czeka na odpowiedź usługi krajowej");
    map.answer(name);
    await map.ready;
    if (asked) assert.ok(map.asked.includes("gmina"));
  }
});
