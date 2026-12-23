import assert from "node:assert/strict";
import test from "node:test";
import { createPlaceCatalog } from "../app/js/location/place-catalog.js";

const units = new Map(Object.entries({
  "02": "PIERWSZE", "0201": "alfowy", "0201011": "Łąkowo", "0201022": "Łąkowo",
  "04": "DRUGIE", "0401": "betowy", "0401012": "Nowa Gmina",
}).map(([code, name]) => [code, { name }]));
const rows = {
  "02": [["0000001", "Łąkowo", "0201011", "miasto", "0000001"], ["0000008", "Łąkowo", "0201022", "osada leśna", "0000008"],
    ["0000002", "Łąkowo", "0201022", "wieś", "0000002"],
    ["0000003", "Łąkowo Górne", "0201022", "część wsi", "0000002"], ["0000004", "Nowa Wieś", "0201022", "wieś", "0000004"]],
  "04": [["0000005", "Nowa Wieś", "0401012", "wieś", "0000005"], ["0000006", "Stare Łąkowo", "0401012", "wieś", "0000006"],
    ["0000007", "Testowo-Zdrój", "0401012", "wieś", "0000007"]],
};
const client = { units: async () => units, places: async (code) => rows[code] ?? [] };
const codes = (places) => places.map(({ simc }) => simc);

test("lista miejscowości stawia dokładną nazwę i miasto na początku, bez części miejscowości", async () => {
  const catalog = createPlaceCatalog({ client });
  const found = await catalog.search(" łąkowo ");
  assert.deepEqual(codes(found), ["0000001", "0000002", "0000006"]);
  assert.deepEqual(found[0], { name: "Łąkowo", teryt: "0201011", simc: "0000001", gmina: "Łąkowo", powiat: "alfowy", wojewodztwo: "pierwsze" });
  assert.deepEqual(codes(await catalog.search("lakowo")), codes(found));
  assert.deepEqual(codes(await catalog.search("testowo zdrój")), ["0000007"]);
  assert.deepEqual(await catalog.search("x"), []);
  assert.deepEqual(await catalog.search("nieistniejąca"), []);
});

test("dopisany powiat, gmina lub województwo zawęża powtarzającą się nazwę", async () => {
  const catalog = createPlaceCatalog({ client });
  assert.deepEqual(codes(await catalog.search("Nowa Wieś")), ["0000004", "0000005"]);
  assert.deepEqual(codes(await catalog.search("nowa wieś betowy")), ["0000005"]);
  assert.deepEqual(codes(await catalog.search("nowa wieś pierwsze")), ["0000004"]);
});

test("miasto wybrane w Start jako gmina ma jeden odpowiednik, gmina wiejska żadnego", async () => {
  const catalog = createPlaceCatalog({ client });
  assert.equal((await catalog.city("0201011")).simc, "0000001");
  assert.equal(await catalog.city("0201022"), null);
});

test("po błędzie pobrania lista jest wczytywana ponownie", async () => {
  let fail = true;
  const catalog = createPlaceCatalog({ client: { ...client, places: async (code) => {
    if (fail) throw new Error("HTTP 503");
    return client.places(code);
  } } });
  await assert.rejects(catalog.search("łąkowo"), /503/);
  fail = false;
  assert.equal((await catalog.search("łąkowo")).length, 3);
});
