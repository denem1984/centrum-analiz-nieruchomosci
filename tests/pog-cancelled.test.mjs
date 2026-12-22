import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { cancelledAtPoint, cancelledHereText, cancelledInParcel, cancelledParts } from "../app/js/modules/dzialki/pog-cancelled.js";
import { cancelledText, pogActs } from "../app/js/modules/dzialki/pog-acts.js";
import { pogDetails, readPogZones } from "../app/js/modules/dzialki/planning-pog.js";
import { pogReport } from "../app/js/modules/dzialki/pog-info.js";

const folder = new URL("../app/data/pog/", import.meta.url);
const fromDisk = async url => new Response(await readFile(new URL(url)));
const square = (west, south, size) => ({ type: "Polygon", coordinates: [[[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]]] });
const area = (oznaczenie, west, south, size) => ({ oznaczenie, properties: { oznaczenie }, bbox: [west, south, west + size, south + size], geometry: square(west, south, size) });
const parts = { features: [area("1SJ", 20, 50, 0.01)], infill: [area("7OUZ", 20.05, 50, 0.01)] };

test("nieważność jest sprawdzana dla punktu i dla powierzchni działki", () => {
  assert.deepEqual(cancelledAtPoint(parts, { lat: 50.005, lng: 20.005 }), { names: ["1SJ"], share: 1 });
  assert.deepEqual(cancelledAtPoint(parts, { lat: 50.005, lng: 20.02 }), { names: [], share: 0 });
  assert.equal(cancelledInParcel(parts, square(20.002, 50.002, 0.002)).share, 1);
  const half = cancelledInParcel(parts, square(20.005, 50, 0.01));
  assert.deepEqual(half.names, ["1SJ"]);
  assert.ok(Math.abs(half.share - 0.5) < 0.02);
  assert.deepEqual(cancelledInParcel(parts, square(20.02, 50, 0.01)), { names: [], share: 0 });
  assert.deepEqual(cancelledInParcel(parts, { type: "MultiPolygon", coordinates: [square(20.052, 50.002, 0.002).coordinates] }), { names: ["7OUZ"], share: 1 });
});

test("opis odróżnia całą działkę, jej część, styk i brak nieważności", () => {
  assert.match(cancelledHereText({ names: ["1SJ"], share: 1 }), /^NIEWAŻNE DLA TEJ DZIAŁKI: strefa 1SJ\. /);
  assert.match(cancelledHereText({ names: ["1SJ", "2SU", "7OUZ"], share: 0.4 }), /^NIEWAŻNE DLA CZĘŚCI DZIAŁKI \(ok\. 40%\): strefy 1SJ, 2SU i obszar uzupełnienia zabudowy 7OUZ\. /);
  assert.match(cancelledHereText({ names: ["1SJ"], share: 0.002 }), /styka się/);
  assert.equal(cancelledHereText({ names: [], share: 0 }), "Ta działka leży poza unieważnioną częścią planu.");
  assert.match(cancelledHereText({ names: ["7OUZ"], share: 1 }, "point"), /^W tym miejscu unieważniono: obszar/);
});

const empty = { zones: [], plan: null };
async function lublin(point, options = {}) {
  const { act } = await pogActs("066301", { fetchImpl: fromDisk });
  const fetchImpl = options.fetchImpl ?? (async url => String(url).startsWith("file:") ? fromDisk(url) : new Response("{\"features\":[]}"));
  return pogDetails("pogPending", point, { signal: new AbortController().signal, today: "2026-12-22", acts: () => act, fetchImpl,
    snapshot: () => ({ plan: act, zones: [{ oznaczenie: "149SU" }], infill: ["64OUZ"], source: "GML" }), municipal: () => null, parcel: options.parcel });
}

test("raport oznacza unieważnioną strefę, a poza nią uspokaja", async () => {
  const { features } = await cancelledParts("066301", readPogZones, { fetchImpl: fromDisk });
  const zone = features.find(({ properties }) => properties.oznaczenie === "149SU");
  const [west, south, east, north] = zone.bbox;
  let point;
  for (let i = 1; i < 20 && !point; i++) for (let j = 1; j < 20 && !point; j++) {
    const candidate = { lng: west + i * (east - west) / 20, lat: south + j * (north - south) / 20 };
    if (cancelledAtPoint({ features: [zone], infill: [] }, candidate).names.length) point = candidate;
  }
  const report = pending => pogReport({ adopted: empty, pending, draft: empty, draftZones: [], incomplete: false }, "2026-12-22").text;
  const inside = report(await lublin(point, { parcel: zone.geometry }));
  assert.match(inside, /^NIEWAŻNE DLA TEJ DZIAŁKI: strefa 149SU/m);
  assert.match(inside, /^UNIEWAŻNIONA strefa 149SU/m);
  assert.match(inside, /w części \(strefa 149SU; strefa 704SJ – działka 376;/);
  const outside = report(await lublin({ lat: 51.24, lng: 22.52 }, { parcel: square(22.52, 51.24, 0.0005) }));
  assert.match(outside, /poza unieważnioną częścią planu/);
  assert.match(outside, /^Strefa 149SU/m);
  const failed = report(await lublin(point, { parcel: zone.geometry, fetchImpl: async () => { throw new Error("brak"); } }));
  assert.doesNotMatch(failed, /poza unieważnioną/);
  assert.match(failed, /UWAGA: stwierdzono nieważność/);
});

test("każda uchwała unieważniona w części ma opis i granice, a pozostałe ich nie mają", async () => {
  const names = await readdir(folder), codes = [];
  for (const name of names.filter(item => /^uchwaly-\d\d\.json$/.test(item))) for (const [code, item] of Object.entries(JSON.parse(await readFile(new URL(name, folder), "utf8")).gminy)) {
    if (item.un?.z !== "część") { assert.equal(item.un?.o, undefined, code); continue; }
    codes.push(code);
    assert.ok(item.un.o, code);
    const { features, infill } = readPogZones(JSON.parse(await readFile(new URL("niewazne-" + code + ".json", folder), "utf8")));
    const listed = new Set(item.un.o.match(/\b\d+(?:S[A-Z]|OUZ)\b/g));
    assert.deepEqual(new Set([...features.map(({ properties }) => properties.oznaczenie), ...infill.map(({ oznaczenie }) => oznaczenie)]), listed, code);
  }
  assert.deepEqual(names.filter(name => name.startsWith("niewazne-")).map(name => name.slice(9, 15)).sort(), codes.sort());
});

test("rozstrzygnięcie jest przypisane do właściwej gminy", async () => {
  const act = async code => (await pogActs(code, { fetchImpl: fromDisk })).act;
  assert.equal((await act("060610")).uniewaznienie, undefined); // Ten sam numer uchwały ma Rejowiec.
  assert.equal((await act("060315")).uniewaznienie.zakres, "część");
  for (const code of ["181902", "181905"]) assert.match(cancelledText((await act(code)).uniewaznienie), /w całości.*podaje numer uchwały/);
  await assert.rejects(access(new URL("181905.json.gz", folder)));
});
