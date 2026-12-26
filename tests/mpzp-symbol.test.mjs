import test from "node:test";
import assert from "node:assert/strict";
import { NO_ZONE_NOTICE, planSymbolText, setPlanDrawing, setPlanSymbol, subscribePlanSymbols, withPlanSymbol } from "../app/js/modules/dzialki/mpzp-symbol.js";
import { drawnInFrame, mpzpDrawing, readDrawing, readParts, startDrawing } from "../app/js/modules/dzialki/mpzp-popup-drawing.js";
import { renderMpzp } from "../app/js/modules/dzialki/planning-popup.js";
import { mountParcelPdf, setParcelReportLocation } from "../app/js/modules/dzialki/report-ui.js";
import { createPropertyVerification } from "../app/js/location/property-verification.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const ID = "998877_2.0001.12/3";
const geometry = { type: "Polygon", coordinates: [[[17, 53], [17.001, 53], [17.001, 53.001], [17, 53.001], [17, 53]]] };
const failing = { fetchImpl: async () => new Response(null, { status: 503 }) };
const show = data => {
  const { document } = createFakeDom();
  const root = document.createElement("div");
  const found = renderMpzp(document, root, data);
  return { root, found, inputs: root.querySelectorAll("input") };
};

test("wpisane oznaczenie trafia do danych działki i zastępuje uwagę o braku przeznaczenia", t => {
  t.after(() => setPlanSymbol(ID, {}));
  const parcel = { id: ID, notices: [NO_ZONE_NOTICE, "Inna uwaga"], fields: [["Gmina", "Testowa"], ["Zagospodarowanie (MPZP)", "Plan testowy"]] };
  assert.equal(withPlanSymbol(parcel), parcel);
  setPlanSymbol(ID, { symbol: " 02  P,U ", opis: "produkcja i usługi" });
  const result = withPlanSymbol(parcel);
  assert.deepEqual(result.fields, [["Gmina", "Testowa"], ["Zagospodarowanie (MPZP)", "Plan testowy\nOznaczenie z rysunku planu: 02 P,U – produkcja i usługi"]]);
  assert.deepEqual(result.notices, ["Inna uwaga"]);
  assert.equal(parcel.notices.length, 2, "dane źródłowe zostają bez zmian");
  assert.equal(withPlanSymbol({ ...parcel, id: "998877_2.0001.13" }).notices.length, 2, "wpis dotyczy tylko swojej działki");
  setPlanSymbol(ID, { symbol: " ", opis: "" });
  assert.equal(planSymbolText(ID), "");
});

test("rysunek planu dochodzi do danych działki także bez wpisanego oznaczenia", () => {
  const parcel = { id: ID, fields: [["Zagospodarowanie (MPZP)", "Plan testowy"]] };
  const drawing = { image: "data:image/png;base64,AA==", source: "GUGiK / Geoportal" };
  setPlanDrawing(ID, drawing);
  assert.deepEqual(withPlanSymbol(parcel), { ...parcel, planDrawing: { id: ID, ...drawing } });
  setPlanSymbol(ID, { symbol: "3MN" });
  assert.equal(withPlanSymbol(parcel).planDrawing.id, ID);
  assert.match(withPlanSymbol(parcel).fields[0][1], /3MN$/);
  setPlanSymbol(ID, {});
  setPlanDrawing(ID, null);
  assert.equal(withPlanSymbol(parcel), parcel);
});

test("popup od razu ma rysunek i pole, a symbol z tekstu źródła ich nie wymaga", t => {
  t.after(() => setPlanSymbol(ID, {}));
  const base = { geometry, parcelId: ID, drawingOptions: failing };
  const { root, inputs } = show({ ...base, plans: [{ tytul: "Plan testowy" }] });
  const details = root.querySelector("details");
  assert.equal(details.open, true);
  assert.equal(details.hidden, false);
  assert.equal(inputs.length, 2);
  inputs[0].value = "3MN";
  inputs[0].dispatch("input");
  assert.equal(root.children[0].textContent, "Oznaczenie z rysunku planu: 3MN");
  assert.equal(root.children[0].hidden, false);
  assert.equal(show({ ...base, plans: [{ tytul: "Plan testowy" }] }).inputs[0].value, "3MN", "wpis zostaje po ponownym kliknięciu działki");
  setPlanSymbol(ID, {});
  assert.equal(show({ ...base, plans: [{ tytul: "Plan testowy", zone: "3U – Usługi" }] }).inputs.length, 0);
  const none = show({ ...base, plans: [], mpzp: null });
  assert.equal(none.found, false);
  assert.equal(none.root.querySelector("details").hidden, true, "bez planu i rysunku blok jest ukryty");
  assert.equal(none.root.children.at(-1).hidden, true, "pole też jest ukryte");
});

test("link do uchwały stoi pod polem na opis i nie powtarza się na dole", () => {
  const base = { geometry, parcelId: ID, drawingOptions: failing };
  const act = (number, href) => ({ tytul: "Plan " + number, uchwala: number, links: [{ label: "Uchwała", href }, { label: "GML", href: href + ".gml" }] });
  const names = node => node.querySelectorAll("a").map(anchor => anchor.textContent);
  const one = show({ ...base, plans: [act("I/1/2020", "https://example.org/a")] }).root;
  const form = one.children.find(node => node.className === "dzialki-mpzp-symbol");
  assert.deepEqual(names(form), ["Otwórz uchwałę"]);
  assert.deepEqual(names(one), ["Otwórz uchwałę", "GML"]);
  const two = show({ ...base, plans: [act("Uchwała nr I/1/2020", "https://example.org/a"), act("II/2/2021", "https://example.org/b")] }).root;
  assert.deepEqual(names(two), ["Otwórz uchwałę I/1/2020", "Otwórz uchwałę II/2/2021", "GML", "GML"]);
  assert.deepEqual(names(show({ ...base, plans: [act("I/1/2020", "javascript:alert(1)")] }).root), []);
  const page = (href, ...more) => show({ ...base, plans: [{ tytul: "Plan testowy", links: [{ label: "Dokument planu", href }, ...more] }] }).root;
  const named = page("https://example.org/plan", { label: "GML", href: "https://example.org/a.gml" });
  assert.deepEqual(names(named.children.find(node => node.className === "dzialki-mpzp-symbol")), ["Dokument planu"]);
  assert.deepEqual(names(named), ["Dokument planu", "GML"]);
  assert.deepEqual(names(page("https://example.org/a", { label: "Uchwała", href: "https://example.org/a" })), ["Otwórz uchwałę"], "ten sam adres jest raz");
  const titled = (tytul, href) => ({ tytul, links: [{ label: "Dokument planu", href }] });
  const pair = show({ ...base, plans: [titled("UCHWAŁA NR IV/24/148 RADY GMINY", "https://example.org/a"), titled("Plan wsi Testowa", "https://example.org/b")] }).root;
  assert.deepEqual(names(pair), ["Dokument planu IV/24/148", "Dokument planu – Plan wsi Testowa"], "numer jest też w samym tytule");
  const bare = show({ parcelId: ID, plans: [act("I/1/2020", "https://example.org/a")] });
  assert.equal(bare.inputs.length, 2, "pola są także bez kształtu działki");
  assert.deepEqual(names(bare.root), ["Otwórz uchwałę", "GML"]);
  const known = show({ ...base, plans: [{ ...act("I/1/2020", "https://example.org/a"), zone: "3U" }] }).root;
  assert.deepEqual(names(known), ["Uchwała", "GML"], "gdy symbol podało źródło, układ zostaje bez zmian");
});

test("po rysunku krajowym pytana jest usługa gminy, a awaria obu daje ponowienie", async () => {
  const asked = [];
  const { root } = show({ geometry, parcelId: ID, plans: [{ tytul: "Plan testowy" }],
    drawingSource: { endpoint: "https://wms.example.com/mpzp", layers: ["plan"], crs: "EPSG:3857" },
    drawingOptions: { fetchImpl: async url => { asked.push(new URL(url).hostname); return new Response(null, { status: 503 }); } } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(asked, ["mapy.geoportal.gov.pl", "mapy.geoportal.gov.pl", "wms.example.com"]);
  assert.match(root.textContent, /Nie udało się wczytać rysunku/);
  const buttons = root.querySelectorAll("button");
  assert.deepEqual(buttons.map(button => [button.textContent, button.hidden]), [["Oddal", true], ["Przybliż", true], ["Na całe okno", true], ["Spróbuj ponownie", false]]);
  const width = url => { const [west, , east] = new URL(url).searchParams.get("bbox").split(",").map(Number); return east - west; };
  assert.ok(Math.abs(width(mpzpDrawing(geometry, undefined, 2).url) / width(mpzpDrawing(geometry).url) - 2) < 1e-9);
});

test("po błędzie obu usług okienko od razu mówi o braku rysunku i nie pyta serwera gminy, dopóki ktoś o to nie poprosi", async () => {
  const asked = [], waiting = [], national = ["mapy.geoportal.gov.pl", "mapy.geoportal.gov.pl"];
  const open = () => show({ geometry, parcelId: ID, plans: [{ tytul: "Plan testowy" }], serviceRefused: true,
    drawingSource: { endpoint: "https://wms.example.com/mpzp", layers: ["plan"], crs: "EPSG:3857" },
    drawingOptions: { fetchImpl: async url => { asked.push(new URL(url).hostname); await new Promise(resolve => waiting.push(resolve)); return new Response(null, { status: 503 }); } } }).root;
  const wait = () => new Promise(resolve => setTimeout(resolve, 10));
  const finish = async () => { for (let i = 0; i < 4; i++) { for (const release of waiting.splice(0)) release(); await wait(); } };
  const state = root => [root.querySelector("details").querySelector("p").textContent, root.querySelectorAll("button").at(-1).hidden];
  const root = open(), unavailable = ["Rysunek jest teraz niedostępny.", false];
  assert.deepEqual(state(root), unavailable, "bez czekania na odpowiedź");
  await finish();
  assert.deepEqual([state(root), asked.splice(0)], [unavailable, national]);
  root.querySelectorAll("button").at(-1).click();
  assert.deepEqual(state(root), ["Wczytywanie rysunku…", true]);
  await finish();
  assert.deepEqual([state(root), asked.splice(0)], [["Nie udało się wczytać rysunku.", false], [...national, "wms.example.com"]]);
  const second = open();
  second.querySelectorAll("button").at(-1).click();
  assert.deepEqual(state(second), ["Wczytywanie rysunku…", true], "przycisk działa też w trakcie sprawdzania w tle");
  await finish();
  assert.deepEqual([state(second)[1], asked], [false, [...national, ...national, "wms.example.com"]]);
});

test("rysunek samego sąsiedztwa nie zastępuje rysunku działki", () => {
  const width = 10, pixels = new Uint32Array(100), frame = [3.2, 3.2, 3, 3];
  assert.equal(drawnInFrame(pixels, width, 10, frame), false);
  pixels[0] = 0xff0000ff;
  pixels[4 * width + 4] = 0xffffffff;
  assert.equal(drawnInFrame(pixels, width, 10, frame), false, "białe tło to nie rysunek");
  pixels[5 * width + 5] = 0xff000000;
  assert.equal(drawnInFrame(pixels, width, 10, frame), true);
  const [left, top, across, down] = mpzpDrawing(geometry).frame;
  assert.ok(Math.abs(left * 2 + across - 620) < 0.01 && Math.abs(top * 2 + down - 420) < 0.01, "działka leży na środku obrazu");
});

test("mała działka może być oddalona, a ogromna zaczyna od widocznego zbliżenia", async () => {
  const parcel = side => ({ type: "Polygon", coordinates: [[[17, 53], [17 + side, 53], [17 + side, 53 + side], [17, 53 + side], [17, 53]]] });
  assert.equal(mpzpDrawing(parcel(0.0003)).visible, true);
  assert.equal(mpzpDrawing(parcel(0.0003), undefined, 4).visible, true);
  assert.equal(mpzpDrawing(parcel(0.0003), undefined, 4).width, 1240);
  assert.equal(mpzpDrawing(parcel(0.05)).visible, false);
  const asked = [];
  show({ geometry: parcel(0.05), parcelId: ID, plans: [{ tytul: "Plan testowy" }],
    drawingOptions: { fetchImpl: async url => { asked.push(url); return new Response(null, { status: 503 }); } } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(asked.length && asked.every(url => mpzpDrawing(parcel(0.05), undefined, 0.25).tiles.some(tile => tile.url === url)));
});

test("rysunek dużej działki powstaje z części, które pokrywają ją całą", async () => {
  const parcel = side => ({ type: "Polygon", coordinates: [[[17, 53], [17 + side, 53], [17 + side, 53 + side * 0.6], [17, 53 + side * 0.6], [17, 53]]] });
  const box = url => new URL(url).searchParams.get("bbox").split(",").map(Number);
  assert.equal(mpzpDrawing(parcel(0.003)).tiles.length, 1);
  assert.equal(mpzpDrawing(parcel(0.012)).parts, null, "składany rysunek nie jest dzielony dodatkowo");
  for (const [side, count] of [[0.012, 4], [0.018, 9]]) {
    const drawing = mpzpDrawing(parcel(side)), { tiles, width, height } = drawing, across = Math.sqrt(count);
    assert.deepEqual([tiles.length, drawing.visible, width, height], [count, true, 2480, 1680]);
    assert.equal(tiles.reduce((area, tile) => area + tile.width * tile.height, 0), width * height, "bez przerw i nakładania");
    for (let i = 0; i < count; i++) {
      const [west, south, east, north] = box(tiles[i].url);
      // Dokładność usługi krajowej: najwyżej 1,1 m na piksel.
      assert.ok((east - west) / 1240 <= 1.1 && (north - south) / 840 <= 1.1);
      if (i % across) assert.ok(Math.abs(west - box(tiles[i - 1].url)[2]) < 1e-6);
      if (i >= across) assert.ok(Math.abs(north - box(tiles[i - across].url)[1]) < 1e-6);
    }
    const [left, top, right, bottom] = [drawing.frame[0], drawing.frame[1], width - drawing.frame[0] - drawing.frame[2], height - drawing.frame[1] - drawing.frame[3]];
    assert.ok(Math.min(left, top, right, bottom) > 50, "działka mieści się w całości z marginesem");
    assert.equal(mpzpDrawing(parcel(side), { endpoint: "https://wms.example.com/mpzp", layers: ["plan"], crs: "EPSG:3857" }).tiles.length, 1, "usługa gminy dostaje jedno zapytanie");
  }
  const asked = [], large = parcel(0.012);
  show({ geometry: large, parcelId: ID, plans: [{ tytul: "Plan testowy" }], drawingOptions: { fetchImpl: async url => { asked.push(url); return new Response(null, { status: 503 }); } } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(asked, [...mpzpDrawing(large).tiles, ...mpzpDrawing(large, undefined, 0.25).parts].map(tile => tile.url), "po awarii zostaje zbliżenie w jednym obrazie");
});

test("brakująca część dużego rysunku jest oznaczona, a nie pusta", async t => {
  const side = 0.012, drawing = mpzpDrawing({ type: "Polygon", coordinates: [[[17, 53], [17 + side, 53], [17 + side, 53 + side * 0.6], [17, 53 + side * 0.6], [17, 53]]] });
  const before = [globalThis.createImageBitmap, globalThis.Path2D];
  t.after(() => { [globalThis.createImageBitmap, globalThis.Path2D] = before; });
  globalThis.createImageBitmap = async () => ({ width: 1240, height: 840, close() {} });
  globalThis.Path2D = class {};
  const read = async (failing, color = 0xff00ff00) => {
    const texts = [], filled = [], drawn = [], pixels = new Uint32Array(drawing.width * drawing.height);
    const ctx = { drawImage: (image, x, y) => { drawn.push([x, y]); if (color) pixels[(y + 420) * drawing.width + x + 620] = color; }, getImageData: () => ({ data: { buffer: pixels.buffer } }),
      fillRect: (...box) => filled.push(box), fillText: text => texts.push(text), setTransform() {}, stroke() {} };
    const document = { createElement: () => ({ getContext: () => ctx, toDataURL: () => "data:image/png;base64,AA==" }) };
    const result = await readDrawing(document, drawing, async url => failing.includes(url) ? new Response(null, { status: 500 }) : new Response("x"), new AbortController().signal, new Map());
    return { result, texts, filled, drawn };
  };
  const urls = drawing.tiles.map(tile => tile.url), part = await read([urls[1]]);
  assert.equal(part.drawn.length, 3);
  assert.deepEqual(part.filled[0], [1240, 0, 1240, 840]);
  assert.match(part.texts.join(), /Usługa nie wydała tej części rysunku/);
  assert.ok(part.result.onParcel && part.result.report);
  assert.equal((await read([])).texts.length, 0);
  await assert.rejects(read(urls));
  await assert.rejects(read([urls[1]], 0), /Niepełny rysunek/, "bez rysunku na działce brak części to awaria, a nie brak planu");
});

test("rysunek krajowy pokazuje się po pierwszej części, a wynik składa skan na warstwach wektorowych", async t => {
  const drawing = mpzpDrawing(geometry), [vector, scan] = drawing.parts.map(part => part.url);
  assert.deepEqual([vector, scan].map(url => new URL(url).searchParams.get("layers")), ["wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt", "raster"]);
  const before = [globalThis.createImageBitmap, globalThis.Path2D];
  t.after(() => { [globalThis.createImageBitmap, globalThis.Path2D] = before; });
  globalThis.createImageBitmap = async blob => ({ width: drawing.tileWidth, height: drawing.tileHeight, name: await blob.text(), close() {} });
  globalThis.Path2D = class {};
  const EMPTY = 0, HALF = 1, FULL = 2, centre = (drawing.height / 2 | 0) * drawing.width + (drawing.width / 2 | 0);
  const document = { createElement: () => {
    const pixels = new Uint32Array(drawing.width * drawing.height), drawn = [];
    return { getContext: () => ({ drawImage: ({ name }) => {
      drawn.push(name);
      const [, amount] = name.split(":");
      if (Number(amount) === FULL) pixels.fill(0xffaabbcc);
      if (Number(amount) !== EMPTY) pixels[centre] = 0xff00ff00;
    }, getImageData: () => ({ data: { buffer: pixels.buffer } }), setTransform() {}, stroke() {}, fillRect() {} }), toDataURL: () => drawn.join("+") };
  } };
  // Odpowiedź: [opóźnienie, zawartość] albo [opóźnienie, null] dla błędu opisanego tekstem.
  const read = async (vectorReply, scanReply) => {
    const shown = [], aborted = [];
    const fetchImpl = (url, { signal }) => new Promise((resolve, reject) => {
      const [name, [delay, amount]] = url === vector ? ["wektor", vectorReply] : ["skan", scanReply];
      signal.addEventListener("abort", () => { if (!done) aborted.push(name); reject(signal.reason); });
      let done = false;
      setTimeout(() => {
        done = true;
        resolve(amount === null ? new Response("<ServerException/>", { headers: { "content-type": "text/xml" } })
          : new Response(name + ":" + amount, { headers: { "content-type": "image/png" } }));
      }, delay);
    });
    const result = await readParts(document, drawing, fetchImpl, new AbortController().signal, async part => { shown.push(part.url); }).catch(() => "błąd");
    return [shown, result?.url ?? result, Boolean(result?.partial), Boolean(result?.report), aborted];
  };
  assert.deepEqual(await read([20, HALF], [1, HALF]), [["skan:1"], "wektor:1+skan:1", false, true, []], "skan jest zawsze na wierzchu");
  assert.deepEqual(await read([1, HALF], [20, EMPTY]), [["wektor:1"], "wektor:1+skan:0", false, true, []]);
  assert.deepEqual(await read([200, HALF], [1, FULL]), [[], "skan:2", false, true, ["wektor"]], "pełny skan zakrywa resztę, więc nie ma na co czekać");
  assert.deepEqual(await read([1, EMPTY], [20, HALF]), [[], "wektor:0+skan:1", false, true, []]);
  assert.deepEqual(await read([20, null], [1, HALF]), [["skan:1"], "skan:1", true, false, []], "niepełny rysunek nie trafia do raportu");
  assert.deepEqual(await read([1, null], [20, HALF]), [["skan:1"], "skan:1", true, false, []]);
  assert.deepEqual((await read([20, null], [1, EMPTY]))[1], "błąd", "pusta część i awaria drugiej to nie brak planu");
  assert.deepEqual((await read([1, null], [1, null]))[1], "błąd");
  assert.deepEqual((await read([1, EMPTY], [5, EMPTY]))[1], null);
});

test("pusta część obok narysowanych jest pytana jeszcze raz, a serwer miasta z pełnym rysunkiem dostaje te same części", async t => {
  const large = { type: "Polygon", coordinates: [[[17, 53], [17.012, 53], [17.012, 53.0072], [17, 53.0072], [17, 53]]] }, drawing = mpzpDrawing(large);
  const before = [globalThis.createImageBitmap, globalThis.Path2D];
  t.after(() => { [globalThis.createImageBitmap, globalThis.Path2D] = before; });
  globalThis.createImageBitmap = async blob => ({ width: 1240, height: 840, color: Number(await blob.text()) && 0xff00ff00, close() {} });
  globalThis.Path2D = class {};
  // Odpowiedzi kolejnych pytań o tę samą część; 0 to obraz pusty.
  const read = async (shape, replies) => {
    const asked = [], pixels = new Uint32Array(shape.width * shape.height);
    const ctx = { drawImage: ({ color }, x, y) => { if (color) pixels[(y + 420) * shape.width + x + 620] = color; }, getImageData: () => ({ data: { buffer: pixels.buffer } }),
      fillRect() {}, fillText() {}, setTransform() {}, stroke() {} };
    const document = { createElement: () => ({ getContext: () => ctx, toDataURL: () => "data:image/png;base64,AA==" }) };
    const result = await readDrawing(document, shape, async url => {
      const i = shape.tiles.findIndex(tile => tile.url === url), reply = replies[i][asked.filter(value => value === i).length];
      asked.push(i);
      return reply === null ? new Response(null, { status: 503 }) : new Response(String(reply));
    }, new AbortController().signal, new Map());
    return [asked, Boolean(result?.onParcel), pixels.filter(Boolean).length];
  };
  assert.deepEqual(await read(drawing, [[7], [0, 7], [7], [7]]), [[0, 1, 2, 3, 1], true, 4]);
  assert.deepEqual(await read(drawing, [[7], [0, 0], [7], [7]]), [[0, 1, 2, 3, 1], true, 3], "dwa puste obrazy to brak planu w tej części");
  assert.deepEqual(await read(drawing, [[7], [0, null], [7], [7]]), [[0, 1, 2, 3, 1], true, 3], "błąd ponowienia nie zabiera pozostałych części");
  assert.deepEqual(await read(drawing, [[0], [0], [0], [0]]), [[0, 1, 2, 3], false, 0], "bez żadnego rysunku nie ma czego uzupełniać");
  const own = mpzpDrawing(large, { endpoint: "https://gis.example.pl/MapServer/WMSServer", layers: ["app.RysunkiAktuPlanowania.MPZP"], crs: "EPSG:3857", ownDrawing: true });
  assert.deepEqual([own.tiles.length, own.parts], [4, null]);
  assert.deepEqual(own.tiles.map(tile => new URL(tile.url).searchParams.get("bbox")), drawing.tiles.map(tile => new URL(tile.url).searchParams.get("bbox")));
  assert.deepEqual((await read(own, [[7], [0], [7], [7]]))[0], [0, 1, 2, 3]);
});

test("pusty skan krajowy jest pytany drugi raz dopiero, gdy żadne źródło nie narysowało działki", async t => {
  const before = [globalThis.createImageBitmap, globalThis.Path2D];
  t.after(() => { [globalThis.createImageBitmap, globalThis.Path2D] = before; setPlanDrawing(ID, null); });
  globalThis.createImageBitmap = async blob => ({ width: 620, height: 420, color: Number(await blob.text()) && 0xff00ff00, close() {} });
  globalThis.Path2D = class {};
  const open = async ({ scans, city, source, plans = [{ tytul: "Plan testowy" }] }) => {
    const asked = [], { document } = createFakeDom(), create = document.createElement.bind(document), root = create("div");
    setPlanDrawing(ID, null);
    document.createElement = name => {
      if (name !== "canvas") return Object.assign(create(name), name === "img" && { decode: async () => {} });
      const pixels = new Uint32Array(620 * 420);
      return { getContext: () => ({ drawImage: ({ color }) => { if (color) pixels[210 * 620 + 310] = color; }, getImageData: () => ({ data: { buffer: pixels.buffer } }), setTransform() {}, stroke() {}, fillRect() {} }),
        toDataURL: () => "data:image/png;base64,AA==" };
    };
    renderMpzp(document, root, { geometry, parcelId: ID, plans, drawingSource: source, drawingOptions: { fetchImpl: async url => {
      const { hostname, searchParams } = new URL(url), name = hostname === "mapy.geoportal.gov.pl" ? searchParams.get("layers") === "raster" ? "skan" : "wektor" : "miasto";
      asked.push(name);
      return new Response(String(name === "skan" ? scans.shift() : name === "miasto" ? city : 0), { headers: { "content-type": "image/png" } });
    } } });
    await new Promise(resolve => setTimeout(resolve, 60));
    return [asked.join(" "), withPlanSymbol({ id: ID, fields: [] }).planDrawing?.source];
  };
  const source = { endpoint: "https://wms.example.com/mpzp", layers: ["plan"], crs: "EPSG:3857" };
  assert.deepEqual(await open({ scans: [0, 7] }), ["wektor skan skan", "GUGiK / Geoportal"]);
  assert.deepEqual(await open({ scans: [0, 0] }), ["wektor skan skan", undefined], "najwyżej jedno ponowienie");
  assert.deepEqual(await open({ scans: [7] }), ["wektor skan", "GUGiK / Geoportal"]);
  assert.deepEqual(await open({ scans: [0], city: 7, source }), ["wektor skan miasto", "usługa mapowa gminy"]);
  assert.deepEqual(await open({ scans: [0, 7], city: 0, source }), ["wektor skan miasto skan", "GUGiK / Geoportal"]);
  assert.deepEqual(await open({ scans: [0], plans: [] }), ["wektor skan", undefined], "bez planu nie ma czego szukać");
  const own = { ...source, ownDrawing: true };
  assert.deepEqual(await open({ scans: [], city: 7, source: own }), ["miasto", "usługa mapowa gminy"], "pełny rysunek z miasta nie potrzebuje usługi krajowej");
  assert.deepEqual(await open({ scans: [7], city: 0, source: own }), ["miasto wektor skan", "GUGiK / Geoportal"]);
});

test("plik wskazany w Rejestrze jest czytany dopiero, gdy żadna usługa nie narysowała działki, a bez wycinka zostaje łącze", async t => {
  const before = [globalThis.createImageBitmap, globalThis.Path2D];
  t.after(() => { [globalThis.createImageBitmap, globalThis.Path2D] = before; setPlanDrawing(ID, null); });
  globalThis.createImageBitmap = async image => image.sheet ? { ...image.sheet, close() {} } : { width: 620, height: 420, color: Number(await image.text()) && 0xff00ff00, close() {} };
  globalThis.Path2D = class {};
  const LINK = "https://gmina.example.pl/rysunek.tif";
  const open = async ({ scan = 0, drawn, link = LINK, fail = false, plans = [{ tytul: "Plan testowy" }], zoom = false }) => {
    const { document } = createFakeDom(), create = document.createElement.bind(document), root = create("div"), requests = [], reads = [];
    setPlanDrawing(ID, null);
    document.createElement = name => {
      if (name !== "canvas") return Object.assign(create(name), name === "img" && { decode: async () => {} });
      let pixels;
      const canvas = { width: 620, height: 420, getContext: () => ({ drawImage: ({ color }) => { pixels ??= new Uint32Array(canvas.width * canvas.height); if (color) pixels[canvas.height / 2 * canvas.width + canvas.width / 2] = color; },
        getImageData: () => ({ data: { buffer: (pixels ??= new Uint32Array(canvas.width * canvas.height)).buffer } }), setTransform() {}, stroke() {}, fillRect() {} }), toDataURL: () => "data:image/png;base64,AA==" };
      return canvas;
    };
    let asked = 0;
    renderMpzp(document, root, { geometry, parcelId: ID, plans, drawingOptions: {
      fetchImpl: async () => { asked += 1; return new Response(String(scan), { headers: { "content-type": "image/png" } }); },
      loadFile: async request => {
        requests.push(request);
        return { crs: "EPSG:3857", endpoint: "https://uslugi.example.com/plik", layers: ["plan"], maxResolution: Infinity, planFile: true, link, async read(_document, { box, width, height }, accept) {
          reads.push(box);
          if (fail) throw new Error("awaria");
          if (!drawn) return null;
          const pixels = new Uint32Array(width * height).fill(0xff00ff00), sheet = { sheet: { width, height, color: 0xff00ff00 }, getContext: () => ({ getImageData: () => ({ data: { buffer: pixels.buffer } }) }) };
          return accept(sheet) ? sheet : null;
        } };
      } } });
    await new Promise(resolve => setTimeout(resolve, 60));
    if (zoom) {
      const button = root.querySelectorAll("button").find(item => item.textContent === "Przybliż");
      const services = asked;
      button.click();
      await new Promise(resolve => setTimeout(resolve, 60));
      assert.equal(asked, services, "usługi bez rysunku nie są pytane przy kolejnych skalach");
    }
    const anchor = root.querySelectorAll("a").find(item => item.textContent === "Otwórz rysunek planu");
    return { file: requests.length, id: requests[0]?.parcelId, reads: reads.length, report: withPlanSymbol({ id: ID, fields: [] }).planDrawing?.source, link: anchor?.href };
  };
  assert.deepEqual(await open({ scan: 7 }), { file: 0, id: undefined, reads: 0, report: "GUGiK / Geoportal", link: undefined });
  assert.deepEqual(await open({ drawn: true }), { file: 1, id: ID, reads: 1, report: "Rejestr Urbanistyczny", link: undefined });
  assert.deepEqual(await open({ drawn: true, zoom: true }), { file: 1, id: ID, reads: 2, report: "Rejestr Urbanistyczny", link: undefined });
  assert.deepEqual(await open({}), { file: 1, id: ID, reads: 1, report: undefined, link: LINK });
  assert.deepEqual(await open({ fail: true }), { file: 1, id: ID, reads: 1, report: undefined, link: LINK });
  assert.deepEqual(await open({ link: null }), { file: 1, id: ID, reads: 1, report: undefined, link: undefined });
  assert.equal((await open({ plans: [] })).file, 0, "bez planu nie ma czego szukać");
});

test("zapytania o rysunek ruszają przed odczytem planu, a okienko ich nie powtarza", async () => {
  const start = (shape = geometry) => {
    const asked = [], aborted = [];
    const early = startDrawing(shape, { fetchImpl: async (url, { signal }) => {
      asked.push(url);
      signal.addEventListener("abort", () => aborted.push(url));
      return new Response(null, { status: 503 });
    }, signal: new AbortController().signal });
    return { asked, aborted, early };
  };
  const wait = () => new Promise(resolve => setTimeout(resolve, 20));
  const used = start(), urls = mpzpDrawing(geometry).parts.map(part => part.url);
  await wait();
  assert.deepEqual(used.asked, urls);
  const { root } = show({ geometry, parcelId: ID, plans: [{ tytul: "Plan testowy" }], drawingOptions: { fetchImpl: used.early.fetchImpl } });
  used.early.finish();
  await wait();
  assert.deepEqual([used.asked, used.aborted], [urls, []]);
  root.querySelectorAll("button").at(-1).click();
  await wait();
  assert.deepEqual(used.asked, [...urls, ...urls], "ponowienie pyta od nowa");
  const unused = start();
  await wait();
  unused.early.finish();
  assert.deepEqual(unused.aborted, urls, "niepotrzebny rysunek jest przerywany");
  const large = { type: "Polygon", coordinates: [[[17, 53], [17.018, 53], [17.018, 53.0108], [17, 53.0108], [17, 53]]] }, big = start(large);
  await wait();
  assert.deepEqual(big.asked, mpzpDrawing(large).tiles.slice(0, 2).map(tile => tile.url), "z góry idą tylko dwa zapytania");
  assert.equal(startDrawing(null), null);
});

test("przypomnienie o przeznaczeniu terenu jest przy działce na liście, a nie w okienku na mapie", async t => {
  const { document } = createFakeDom();
  setParcelReportLocation("mpzp-przypomnienie");
  let notices = [NO_ZONE_NOTICE];
  const report = mountParcelPdf(document.body, { getMapNode: () => null, verification: createPropertyVerification(),
    readParcel: async () => ({ id: ID, notices, fields: [["Zagospodarowanie (MPZP)", "Plan testowy"]] }) });
  t.after(() => { report.cleanup(); setParcelReportLocation("mpzp-przypomnienie-koniec"); });
  assert.deepEqual(await report.addParcel({ id: ID }), { message: "Działka " + ID + " jest na liście raportu.", state: "success" });
  const list = () => document.getElementById("dzialki-pdf-parcels").textContent;
  assert.ok(list().includes(NO_ZONE_NOTICE));
  notices = [NO_ZONE_NOTICE, "Inna uwaga."];
  assert.deepEqual(await report.addParcel({ id: ID }), { message: "Działka " + ID + " jest na liście raportu. Inna uwaga.", state: "warning" });
  assert.ok(list().includes(NO_ZONE_NOTICE) && list().includes("Inna uwaga."));
});

test("oznaczenie wpisane przed dodaniem działki i po nim trafia do jednego raportu PDF", async t => {
  const { document } = createFakeDom();
  setParcelReportLocation("mpzp-symbol");
  const drafts = [], downloads = [];
  const report = mountParcelPdf(document.body, { getMapNode: () => null, verification: createPropertyVerification(),
    readParcel: async () => ({ id: ID, notices: [NO_ZONE_NOTICE], fields: [["Zagospodarowanie (MPZP)", "Plan testowy"]] }),
    download: async parcels => { downloads.push(parcels); }, onDraft: draft => drafts.push(draft) });
  t.after(() => { report.cleanup(); setPlanSymbol(ID, {}); setParcelReportLocation("mpzp-symbol-koniec"); });
  const field = parcels => parcels[0].fields[0][1];
  setPlanSymbol(ID, { symbol: "1MN" });
  const added = await report.addParcel({ id: ID });
  assert.equal(added.state, "success");
  assert.match(field(drafts.at(-1).parcels), /rysunku planu: 1MN$/);
  let calls = 0;
  const stop = subscribePlanSymbols(() => { calls += 1; });
  setPlanSymbol(ID, { symbol: "2MN", opis: "zabudowa jednorodzinna" });
  stop();
  assert.equal(calls, 1);
  assert.match(field(drafts.at(-1).parcels), /rysunku planu: 2MN – zabudowa jednorodzinna$/);
  document.getElementById("dzialki-pdf-save").click();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.match(field(downloads[0]), /2MN/);
  document.getElementById("dzialki-pdf-remove-parcel-0").click();
  assert.equal(report.hasDraft(), false, "usuwanie działa na właściwej liście");
});
