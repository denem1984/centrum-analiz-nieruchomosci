import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const read = (path) => readFile(new URL("../app/" + path, import.meta.url), "utf8");
const code = await read("js/load-guard.js");

// Zegar przesuwany ręcznie, żeby test nie czekał prawdziwych sekund.
function page({ stored = {}, online = () => true, storage = true } = {}) {
  const state = { now: 0, resources: 0, menu: 0, reloads: 0, fetches: 0, stored, view: [], listeners: {} };
  let timers = [];
  const add = (run, ms, every) => { const timer = { run, at: state.now + ms, every }; timers.push(timer); return timer; };
  const element = () => ({ setAttribute() {}, addEventListener(type, run) { this[type] = run; } });
  runInNewContext(code, {
    window: { addEventListener: (type, run) => { state.listeners[type] = run; } },
    document: { createElement: element, getElementById: (id) => id === "module-nav" ? { childElementCount: state.menu }
      : { replaceChildren: (...items) => { state.view = items; } } },
    sessionStorage: {
      getItem: (key) => { if (!storage) throw new Error("brak"); return state.stored[key] ?? null; },
      setItem: (key, value) => { state.stored[key] = value; }, removeItem: (key) => { delete state.stored[key]; },
    },
    location: { pathname: "/", search: "", reload: () => { state.reloads += 1; } },
    performance: { getEntriesByType: () => Array(state.resources) },
    fetch: async () => { state.fetches += 1; if (!online()) throw new Error("522"); return { ok: true }; },
    AbortSignal: { timeout() {} }, Date: { now: () => state.now },
    setTimeout: (run, ms) => add(run, ms), setInterval: (run, ms) => add(run, ms, ms),
    clearInterval: (timer) => { timers = timers.filter((item) => item !== timer); },
  });
  state.pass = async (seconds, each = () => {}) => {
    for (let i = 0; i < seconds; i++) {
      state.now += 1000;
      each();
      for (const timer of timers.filter((item) => item.at <= state.now)) {
        if (timer.every) timer.at += timer.every; else timers = timers.filter((item) => item !== timer);
        timer.run();
      }
      await new Promise(setImmediate);
    }
  };
  return state;
}

test("zacięty plik: strona wczytuje się ponownie po 10 sekundach bez postępu", async () => {
  const state = page();
  await state.pass(9);
  assert.equal(state.reloads, 0);
  await state.pass(5);
  assert.equal(state.reloads, 1);
});

test("wolne łącze i uruchomiona aplikacja nie powodują ponownego wczytania", async () => {
  const state = page({ stored: { "centrum:ponowne-wczytanie": "2" } });
  await state.pass(40, () => { state.resources += 1; });
  assert.equal(state.reloads, 0);
  state.menu = 8;
  await state.pass(60);
  state.listeners.error({ target: { tagName: "SCRIPT" } });
  await state.pass(60);
  assert.equal(state.reloads, 0);
  assert.deepEqual(state.stored, {});
});

test("błąd pobrania pliku przyspiesza ponowne wczytanie, a błąd obrazu nie", async () => {
  const state = page();
  state.listeners.error({ target: { tagName: "IMG" } });
  await state.pass(2);
  assert.equal(state.reloads, 0);
  state.listeners.error({ target: { tagName: "SCRIPT" } });
  await state.pass(2);
  assert.equal(state.reloads, 1);
});

test("najwyżej trzy próby, potem komunikat z przyciskiem", async () => {
  for (const options of [{ online: () => false }, { stored: { "centrum:ponowne-wczytanie": "3" } }, { storage: false }]) {
    const state = page(options);
    await state.pass(30);
    assert.equal(state.reloads, 0);
    assert.equal(state.fetches, options.online ? 3 : 0);
    assert.match(state.view[0].textContent, /serwer nie odpowiada/);
    state.view[1].click();
    assert.equal(state.reloads, 1);
  }
});

test("strona wczytuje strażnika przed innymi plikami i bez blokowania", async () => {
  const html = await read("index.html");
  const guard = html.indexOf('<script async src="./js/load-guard.js"></script>');
  assert.ok(guard > 0 && guard < html.indexOf('rel="stylesheet"') && guard < html.indexOf('type="module"'));
});
