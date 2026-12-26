import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { drawingIds, fileUrl, parseDrawings, pixelTransform, planFiles, planFileSource, toGrid } from "../app/js/modules/dzialki/mpzp-file.js";
import { mpzpDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { lzw, openTiff, UnsupportedTiff } from "../app/js/modules/dzialki/tiff.js";

const proj4 = createRequire(import.meta.url)("../app/vendor/dzialki/proj4-2.9.0/proj4.js");
const PUWG = "+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +units=m +no_defs";
const zone = n => `+proj=tmerc +lat_0=0 +lon_0=${n * 3} +k=0.999923 +x_0=${n}500000 +y_0=0 +ellps=GRS80 +units=m +no_defs`;

// Najprostszy zapis TIFF: jeden opis obrazu i bloki jeden po drugim.
function tiff({ width, height, rows = height, spp = 3, bits = 8, compression = 1, photometric = spp >= 3 ? 2 : 1, blocks, tile, extra = [], pages = [] }) {
  const parts = [Buffer.from([73, 73, 42, 0, 0, 0, 0, 0])];
  let size = 8;
  const put = data => { const at = size; parts.push(data); size += data.length; return at; };
  const write = page => {
    const offsets = page.blocks.map(put), counts = page.blocks.map(({ length }) => length), entries = [];
    const add = (tag, type, values) => {
      const bytes = Buffer.concat(values.map(value => { const b = Buffer.alloc({ 2: 1, 3: 2, 4: 4, 12: 8 }[type]); type === 3 ? b.writeUInt16LE(value) : type === 4 ? b.writeUInt32LE(value) : type === 2 ? b.writeUInt8(value) : b.writeDoubleLE(value); return b; }));
      const entry = Buffer.alloc(12);
      entry.writeUInt16LE(tag, 0); entry.writeUInt16LE(type, 2); entry.writeUInt32LE(values.length, 4);
      if (bytes.length <= 4) bytes.copy(entry, 8); else entry.writeUInt32LE(put(bytes), 8);
      entries.push([tag, entry]);
    };
    add(256, 4, [page.width]); add(257, 4, [page.height]); add(258, 3, Array(spp).fill(bits)); add(259, 3, [compression]); add(262, 3, [photometric]); add(277, 3, [spp]);
    if (page.tile) { add(322, 3, [page.tile]); add(323, 3, [page.tile]); add(324, 4, offsets); add(325, 4, counts); } else { add(273, 4, offsets); add(278, 4, [page.rows]); add(279, 4, counts); }
    for (const item of page.extra) add(...item);
    const directory = Buffer.concat([Buffer.alloc(2), ...entries.sort((a, b) => a[0] - b[0]).map(([, entry]) => entry), Buffer.alloc(4)]);
    directory.writeUInt16LE(entries.length, 0);
    return [put(directory), directory];
  };
  const written = [{ width, height, rows, blocks, tile, extra }, ...pages.map(page => ({ rows: page.height, extra: [], ...page }))].map(write);
  parts[0].writeUInt32LE(written[0][0], 4);
  written.forEach(([, directory], i) => { if (written[i + 1]) directory.writeUInt32LE(written[i + 1][0], directory.length - 4); });
  return Buffer.concat(parts);
}
const reader = (file, asked = []) => async (start, length) => { asked.push([start, length]); return new Uint8Array(file.subarray(start, start + length)); };
const pixel = (part, x, y) => [...part.data.subarray((y * part.width + x) * 4, (y * part.width + x) * 4 + 4)];
// Kolor zależy od miejsca, więc pomyłka o jeden piksel jest widoczna.
const colors = (width, height, spp = 3, top = 0) => Buffer.from(Array.from({ length: width * height * spp }, (_, i) => { const x = Math.floor(i / spp) % width, y = Math.floor(i / spp / width) + top; return [x * 7, y * 5, x + y, 255][i % spp] & 255; }));
const color = (x, y) => [x * 7 & 255, y * 5 & 255, x + y & 255, 255];
const near = (actual, expected, tolerance, text) => actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= tolerance, `${text ?? ""} ${actual} zamiast ${expected}`));

function packLzw(bytes) {
  const out = [];
  let buffer = 0, held = 0, bits = 9, table = new Map(), next = 258, word = "";
  const emit = code => { buffer = buffer << bits | code; held += bits; while (held >= 8) { out.push(buffer >> held - 8 & 255); held -= 8; } buffer &= (1 << held) - 1; };
  const code = text => text.length === 1 ? text.charCodeAt(0) : table.get(text);
  emit(256);
  for (const byte of bytes) {
    const longer = word + String.fromCharCode(byte);
    if (longer.length === 1 || table.has(longer)) { word = longer; continue; }
    emit(code(word));
    table.set(longer, next++);
    if (next === 512) bits = 10; else if (next === 1024) bits = 11; else if (next === 2048) bits = 12;
    if (next === 4094) { emit(256); table = new Map(); next = 258; bits = 9; }
    word = String.fromCharCode(byte);
  }
  emit(code(word)); next += 1;
  if (next === 512) bits = 10; else if (next === 1024) bits = 11; else if (next === 2048) bits = 12;
  emit(257);
  if (held) out.push(buffer << 8 - held & 255);
  return Buffer.from(out);
}

test("wycinek pliku ma właściwe piksele dla każdego zapisu używanego przez gminy", async () => {
  const width = 90, height = 70, rows = 16, strips = Array.from({ length: Math.ceil(height / rows) }, (_, i) => colors(width, Math.min(rows, height - i * rows), 3, i * rows));
  const predicted = strips.map(strip => Buffer.from(strip.map((value, i) => i % (width * 3) < 3 ? value : value - strip[i - 3])));
  for (const [name, options] of Object.entries({
    "bez kompresji": { blocks: strips },
    LZW: { compression: 5, blocks: strips.map(packLzw) },
    deflate: { compression: 8, blocks: strips.map(strip => deflateSync(strip)) },
    "deflate z różnicami": { compression: 8, blocks: predicted.map(strip => deflateSync(strip)), extra: [[317, 3, [2]]] },
  })) {
    const part = await (await openTiff(reader(tiff({ width, height, rows, ...options })))).window([10, 20, 40, 60]);
    assert.deepEqual([part.width, part.height, part.x, part.y], [30, 40, 10, 20], name);
    for (const [x, y] of [[0, 0], [29, 39], [5, 12]]) assert.deepEqual(pixel(part, x, y), color(10 + x, 20 + y), name);
  }
});

test("LZW odczytuje dane dłuższe niż jeden słownik", () => {
  const data = Buffer.from(Array.from({ length: 60000 }, (_, i) => i * i % 251 ^ i >> 5 & 63));
  assert.deepEqual(Buffer.from(lzw(packLzw(data), data.length)), data);
  assert.deepEqual([...lzw(packLzw(Buffer.alloc(3000, 9)), 3000)].filter(value => value !== 9), []);
});

test("paleta, odcienie szarości i jeden bit na piksel dają kolory, a brak danych jest przezroczysty", async () => {
  const read = async options => (await openTiff(reader(tiff({ width: 8, height: 1, ...options })))).window([0, 0, 8, 1]);
  const palette = Array.from({ length: 768 }, (_, i) => (i < 256 ? i : i < 512 ? 255 - (i - 256) : 7) * 257);
  assert.deepEqual(pixel(await read({ spp: 1, photometric: 3, blocks: [Buffer.from([0, 1, 2, 3, 4, 5, 6, 200])], extra: [[320, 3, palette]] }), 7, 0), [200, 55, 7, 255]);
  const bits = await read({ spp: 1, bits: 1, photometric: 0, blocks: [Buffer.from([0b10000001])] });
  assert.deepEqual([pixel(bits, 0, 0), pixel(bits, 1, 0), pixel(bits, 7, 0)], [[0, 0, 0, 255], [255, 255, 255, 255], [0, 0, 0, 255]]);
  const nodata = await read({ spp: 1, blocks: [Buffer.from([0, 9, 0, 0, 0, 0, 0, 0])], extra: [[42113, 2, [48, 0]]] });
  assert.deepEqual([pixel(nodata, 0, 0)[3], pixel(nodata, 1, 0)[3]], [0, 255]);
  const empty = await read({ spp: 4, blocks: [Buffer.from(Array.from({ length: 32 }, (_, i) => i % 4 === 3 ? 0 : 90))], extra: [[338, 3, [0]]] });
  assert.deepEqual(pixel(empty, 3, 0), [90, 90, 90, 255], "czwarty kanał z samych zer nie ukrywa kolorów");
  const clear = await read({ spp: 4, blocks: [Buffer.alloc(32)], extra: [[338, 3, [2]]] });
  assert.equal(pixel(clear, 3, 0)[3], 0);
});

test("duży plik jest czytany fragmentami, a z daleka z pomniejszonej kopii", async () => {
  const width = 1024, height = 1024, size = 256;
  const cut = (side, tile) => Array.from({ length: (side / tile) ** 2 }, (_, i) => { const block = Buffer.alloc(tile * tile * 3, 1 + i); return block; });
  const file = tiff({ width, height, tile: size, blocks: cut(width, size), pages: [{ width: 256, height: 256, tile: 256, blocks: [Buffer.alloc(256 * 256 * 3, 99)], extra: [[254, 4, [1]]] }, { width: 512, height: 512, tile: 512, blocks: [Buffer.alloc(512 * 512 * 3, 7)] }] });
  const asked = [], image = await openTiff(reader(file, asked));
  assert.equal(image.levels.length, 2, "osobny arkusz w tym samym pliku nie jest pomniejszoną kopią");
  asked.length = 0;
  const part = await image.window([300, 520, 340, 560]);
  assert.deepEqual([pixel(part, 0, 0)[0], pixel(part, 39, 39)[0]], [10, 10]);
  assert.equal(asked.filter(([, length]) => length === size * size * 3).length, 1, "potrzebny był jeden kafel z szesnastu");
  const small = await image.window([0, 0, 1024, 1024], 4);
  assert.deepEqual([small.width, small.scaleX, pixel(small, 100, 100)[0]], [256, 4, 99]);
  assert.equal(await image.window([2000, 0, 2100, 50]), null, "obszar poza arkuszem");
});

// JPEG z czterema kanałami: kody stałej długości, w każdym bloku jasność i jedna fala w poziomie.
function jpeg(width, height, blocks, wave) {
  const segment = (marker, data) => Buffer.concat([Buffer.from([0xff, marker, data.length + 2 >> 8, data.length + 2 & 255]), Buffer.from(data)]);
  const spp = blocks[0].length, bits = [], put = (value, count) => { for (let i = count - 1; i >= 0; i -= 1) bits.push(value >> i & 1); };
  const last = Array(spp).fill(0);
  for (const block of blocks) block.forEach((value, c) => {
    const target = (value - 128) * 8, diff = target - last[c], size = diff ? 32 - Math.clz32(Math.abs(diff)) : 0;
    last[c] = target;
    put(size, 4);
    put(diff < 0 ? diff + (1 << size) - 1 : diff, size);
    if (wave) { put(0b10, 2); put(wave, 6); }
    put(0, 1);
  });
  while (bits.length % 8) bits.push(1);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) { const byte = Number.parseInt(bits.slice(i, i + 8).join(""), 2); data.push(byte); if (byte === 255) data.push(0); }
  const counts = lengths => Array.from({ length: 16 }, (_, i) => lengths[i + 1] ?? 0);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xdb, [0, ...Array(64).fill(1)]), segment(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, spp, ...Array.from({ length: spp }, (_, i) => [i + 1, 0x11, 0]).flat()]),
    segment(0xc4, [0x00, ...counts({ 4: 13 }), ...Array.from({ length: 13 }, (_, i) => i)]), segment(0xc4, [0x10, ...counts({ 1: 1, 2: 1 }), 0x00, 0x06]),
    segment(0xda, [spp, ...Array.from({ length: spp }, (_, i) => [i + 1, 0x00]).flat(), 0, 63, 0]), Buffer.from(data), Buffer.from([0xff, 0xd9])]);
}

test("JPEG z przezroczystością zachowuje kolory i położenie bloków", async () => {
  const blocks = Array.from({ length: 12 }, (_, i) => [20 + i * 15, 200 - i * 10, 128, 255]);
  const file = tiff({ width: 32, height: 24, spp: 4, compression: 7, blocks: [jpeg(32, 24, blocks)], extra: [[338, 3, [2]]] });
  const part = await (await openTiff(reader(file))).window([10, 9, 30, 20]);
  for (const [x, y] of [[10, 9], [29, 19], [16, 16], [23, 15]]) near(pixel(part, x - 10, y - 9), blocks[(y >> 3) * 4 + (x >> 3)], 1, x + "," + y);
  const waved = await (await openTiff(reader(tiff({ width: 8, height: 8, spp: 4, compression: 7, blocks: [jpeg(8, 8, [[100, 100, 100, 200]], 60)] })))).window([0, 0, 8, 8]);
  for (const x of [0, 3, 7]) near(pixel(waved, x, 4).slice(0, 1), [100 + 60 / 8 * Math.SQRT2 * Math.cos((2 * x + 1) * Math.PI / 16)], 1, "fala w kolumnie " + x);
});

test("plik w innym formacie albo uszkodzony nie daje wycinka", async () => {
  await assert.rejects(openTiff(async () => new Uint8Array(Buffer.from("%PDF-1.7 dokument"))), UnsupportedTiff);
  await assert.rejects(openTiff(async () => new Uint8Array()), UnsupportedTiff);
  const fax = await openTiff(reader(tiff({ width: 8, height: 1, spp: 1, bits: 1, compression: 4, blocks: [Buffer.from([1])] })));
  await assert.rejects(fax.window([0, 0, 8, 1]), UnsupportedTiff);
  const huge = await openTiff(reader(tiff({ width: 20000, height: 20000, blocks: [Buffer.from([1])] })));
  await assert.rejects(huge.window([0, 0, 20000, 20000]), UnsupportedTiff, "zbyt duży wycinek nie jest pobierany");
});

test("położenie działki w pliku zgadza się z biblioteką odwzorowań", () => {
  for (const [lon, lat] of [[17.8767, 50.754], [14.3, 53.9], [23.9, 52.1], [19, 49.3]]) {
    near(toGrid([lon, lat], 2180), proj4("EPSG:4326", PUWG, [lon, lat]), 0.01);
    for (let n = 5; n <= 8; n += 1) if (Math.abs(lon - n * 3) < 2.5) near(toGrid([lon, lat], 2171 + n), proj4("EPSG:4326", zone(n), [lon, lat]), 0.01);
  }
  // Narożniki i środek obrazu wynikowego trafiają w te same piksele, co przeliczenie każdego punktu osobno.
  const geometry = { type: "Polygon", coordinates: [[[17.876, 50.753], [17.878, 50.753], [17.878, 50.755], [17.876, 50.755], [17.876, 50.753]]] };
  const { box, tileWidth, tileHeight } = mpzpDrawing(geometry), geo = { transform: [0.169, 0, 6490710, 0, -0.169, 5624900] };
  const [a, b, c, d, e, f] = pixelTransform(box, tileWidth, tileHeight, geo, 2177);
  for (const [x, y] of [[0, 0], [tileWidth, tileHeight], [tileWidth / 2, tileHeight / 2]]) {
    const point = proj4("EPSG:3857", zone(6), [box[0] + (box[2] - box[0]) * x / tileWidth, box[3] - (box[3] - box[1]) * y / tileHeight]);
    near([a * x + b * y + c, d * x + e * y + f], [(point[0] - 6490710) / 0.169, (5624900 - point[1]) / 0.169], 0.5);
  }
});

const GEOMETRY = { type: "Polygon", coordinates: [[[17, 50], [17.001, 50], [17.001, 50.001], [17, 50.001], [17, 50]]] };
const project = async () => ([lon, lat]) => [(lon - 17) * 71000, (lat - 50) * 111000];
const area = (id, size, ids, { status = "legalforce", commune = "998877" } = {}) => `<wfs:member><app-mpzp:AktPlanowaniaPrzestrzennego gml:id="PL.ZIPPZP.9_${commune}-MPZP_${id}_1"><app-mpzp:tytul>Plan ${id}</app-mpzp:tytul>
  <app-mpzp:status xlink:href="http://inspire.ec.europa.eu/codelist/ProcessStepGeneralValue/${status}"/><gml:posList>${[[-size, -size], [size, -size], [size, size], [-size, size], [-size, -size]].flat().join(" ")}</gml:posList>
  ${ids.map(name => `<app-mpzp:rysunek xlink:href="https://www.gov.pl/zagospodarowanieprzestrzenne/app/RysunekAktuPlanowaniaPrzestrzennego/PL.ZIPPZP.9/${commune}-MPZP/${name}/20260101T000000"/>`).join("")}</app-mpzp:AktPlanowaniaPrzestrzennego></wfs:member>`;
const collection = members => `<wfs:FeatureCollection numberMatched="${members.length}" numberReturned="${members.length}">${members.join("")}</wfs:FeatureCollection>`;
const drawing = (id, href, epsg = 2177) => `<wfs:member><app-mpzp:RysunekAktuPlanowaniaPrzestrzennego gml:id="${id}"><app-mpzp:lacze>${href}</app-mpzp:lacze><app-mpzp:ukladOdniesieniaPrzestrzennego>http://www.opengis.net/def/crs/EPSG/0/${epsg}</app-mpzp:ukladOdniesieniaPrzestrzennego></app-mpzp:RysunekAktuPlanowaniaPrzestrzennego></wfs:member>`;

test("Rejestr wskazuje rysunki planów obowiązujących na działce w dobrej kolejności", async () => {
  const members = [area("duzy", 5000, ["duzy-1", "duzy-2"]), area("zmiana", 900, ["zmiana"]), area("projekt", 900, ["projekt"], { status: "elaboration" }), area("sasiad", 800, ["sasiad"], { commune: "998866" }), area("obok", -1, ["obok"])];
  const asked = [];
  const files = await planFiles({ geometry: GEOMETRY, parcelId: "998877_2.0001.1", loadProjection: project, fetchImpl: async url => {
    const query = new URL(url).searchParams;
    if (query.get("TYPENAMES") === "app-mpzp:AktPlanowaniaPrzestrzennego") return new Response(collection(members));
    asked.push(query.get("RESOURCEID"));
    return new Response(collection(query.get("RESOURCEID").split(",").reverse().map(id => drawing(id, "https://gmina.example.pl/" + id + ".tif?a=1&amp;b=2"))));
  } });
  const id = (name, commune = "998877") => `PL.ZIPPZP.9_${commune}-MPZP_${name}_20260101T000000`;
  assert.deepEqual(files.map(file => file.id), [id("zmiana"), id("duzy-1"), id("duzy-2"), id("sasiad", "998866")]);
  assert.deepEqual([asked.length, files[0].href, files[0].epsg], [1, "https://gmina.example.pl/" + id("zmiana") + ".tif?a=1&b=2", 2177]);
  assert.deepEqual(drawingIds('<app-mpzp:rysunek xlink:href="https://zly.example.com/x"/>'), []);
  assert.deepEqual(parseDrawings(drawing("a", "")), [], "wpis bez łącza");
  const request = new URL(fileUrl(files[0].href, 5, 10));
  assert.deepEqual([request.pathname, ...request.searchParams.values()], ["/api/mpzp-rysunek", files[0].href, "5", "10"]);
});

test("łącze pojawia się tylko dla pliku, który da się otworzyć", async () => {
  const source = async (reply, href = "https://gmina.example.pl/plan.pdf") => {
    let asked = 0;
    const result = planFileSource({ geometry: GEOMETRY, loadProjection: project, fetchImpl: async url => {
      const query = new URL(url).searchParams;
      if (query.has("od")) { asked += 1; return reply(); }
      return new Response(query.get("TYPENAMES").endsWith("AktPlanowaniaPrzestrzennego") && !query.has("RESOURCEID") ? collection([area("plan", 5000, ["rys"])]) : collection([drawing(query.get("RESOURCEID"), href)]));
    } });
    assert.equal(await result.read({}, {}, () => true, new AbortController().signal), null);
    assert.equal(await result.read({}, {}, () => true, new AbortController().signal), null);
    return [result.link, asked];
  };
  assert.deepEqual(await source(() => new Response("%PDF-1.7", { status: 206 })), ["https://gmina.example.pl/plan.pdf", 1], "ten sam plik nie jest pytany drugi raz");
  assert.deepEqual(await source(() => new Response("%PDF-1.7 cały plik")), ["https://gmina.example.pl/plan.pdf", 1]);
  const cut = tiff({ width: 300, height: 300, blocks: [Buffer.alloc(270000, 90)], extra: [[33550, 12, [10000, 10000, 0]], [33922, 12, [0, 0, 0, 5000000, 7000000, 0]]] });
  const moved = Buffer.concat([cut.subarray(0, 4), Buffer.from([8, 0, 0, 0]), cut.subarray(cut.readUInt32LE(4)), Buffer.alloc(200)]);
  assert.deepEqual(await source(() => new Response(moved)), ["https://gmina.example.pl/plan.pdf", 1], "z pliku uciętego przed potrzebnym miejscem zostaje łącze");
  assert.deepEqual(await source(() => new Response("{}", { status: 415 })), ["https://gmina.example.pl/plan.pdf", 1], "tak samo plik PDF");
  assert.deepEqual(await source(() => new Response("{}", { status: 504 })), ["https://gmina.example.pl/plan.pdf", 1], "serwer gminy bywa zamknięty tylko dla usługi");
  assert.deepEqual(await source(() => new Response("{}", { status: 502 })), [null, 2], "niedziałający adres nie jest pokazywany");
  assert.deepEqual((await source(() => new Response("%PDF-1.7", { status: 206 }), "http://gmina.example.pl/plan.pdf"))[0], null);
});
