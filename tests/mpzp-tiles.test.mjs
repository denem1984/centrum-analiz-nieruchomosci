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
  assert.deepEqual(drawn.map(call => call[0]), ["krajowy", "gminny", "przycięty"]);
  assert.ok(Math.abs(drawn[1][1] - size * 0.01 / 1.02) < 1e-9);
});
