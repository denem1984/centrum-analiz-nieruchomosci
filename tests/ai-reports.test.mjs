import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { AI_REPORT_PATH, AI_SECTIONS, aiDraftText, canExportAiText, validAiInput } from "../app/js/ai/contract.js";
import { clearStartAiView, readStartAiView, saveStartAiView } from "../app/js/ai/map-view.js";
import { mountAiReport } from "../app/js/ai/report-ui.js";
import { createGeminiReport } from "../scripts/ai-reports.mjs";
import { limitTrialReport, parseTrialLimit, readTrialSummary } from "../scripts/ai-trial.mjs";
import { createAiPreview } from "../scripts/serve-ai.mjs";
import { createFakeDom } from "./helpers/fake-dom.mjs";

const image = { mime: "image/jpeg", data: "/9j/4AAQ", baseTiles: 4 };
const context = {
  module: "rcn", demo: false, location: "Olsztyn · warmińsko-mazurskie", searchArea: "Olsztyn warmińsko-mazurskie",
  facts: ["Liczba rekordów 12."], mapNote: "Położenie znaczników RCN.", map: image,
};
const researchedAt = "2026-11-29T12:30:00.000Z";
const sections = { map: "Zabudowa w centrum kadru.", analysis: "Próba obejmuje 12 transakcji.",
  web: "Informacje w wynikach odnoszą się do całego miasta.", limitations: "Pełny zasięg wymaga zmiany skali." };
const text = aiDraftText(sections);
const searchResponse = { web: { results: [{
  title: "Inwestycje w <b>Olsztynie</b>", description: "Tekst artykułu.", page_age: "2026-11-23", url: "https://example.com/article",
}] } };
const modelResponse = (value) => ({ candidates: [{
  finishReason: "STOP", content: { parts: [{ thought: true, text: "internal" }, { text: JSON.stringify(value) }] },
}] });

test("kontrakt wymaga kadru RCN i Działek, a dla Gmin obsługuje świadomy brak mapy", () => {
  assert.ok(validAiInput(context));
  assert.ok(!validAiInput({ ...context, map: null }));
  assert.ok(!validAiInput({ ...context, module: "dzialki", map: null }));
  assert.ok(validAiInput({ ...context, module: "gminy", map: null }));
  assert.ok(!validAiInput({ ...context, searchArea: "https://example.com" }));
  assert.ok(!validAiInput({ ...context, map: { ...image, data: "invalid!" } }));
  assert.ok(!validAiInput({ ...context, map: { ...image, data: image.data.repeat(200_000) } }));
  assert.ok(!validAiInput({ ...context, facts: new Array(17).fill("liczba") }));
  assert.deepEqual(text.split("\n\n").map((part) => part.split("\n")[0]), Object.values(AI_SECTIONS));
  for (const part of ["Link https://example.com", "Sesja [1]", "Źródła: raport", "### Bibliografia", "Wiadomości onet.pl"]) {
    assert.ok(!canExportAiText(part), part);
    assert.equal(aiDraftText({ ...sections, web: part }), null);
  }
  assert.equal(aiDraftText({ ...sections, sources: [] }), null);
});

test("kadr ze Startu dotyczy dokładnie tej samej lokalizacji i tego samego trybu", () => {
  const location = { gmina: { terc7: "2862011" }, point: { lat: 53.77 } };
  saveStartAiView(location, { map: image }, true);
  assert.deepEqual(readStartAiView(structuredClone(location), true).map, image);
  assert.equal(readStartAiView(location, false), null);
  assert.equal(readStartAiView({ ...location, point: { lat: 53.78 } }, true), null);
  clearStartAiView();
  assert.equal(readStartAiView(location, true), null);
});

test("Brave wyszukuje bieżące informacje dla okolicy, Gemini dostaje kadr i fragmenty bez adresów URL", async () => {
  const requests = [];
  const metrics = {};
  const service = createGeminiReport({ searchKey: "fake-search", modelKey: "fake-model",
    now: () => new Date(researchedAt),
    fetchImpl: async (url, options) => {
      requests.push([new URL(url), options]);
      return Response.json(requests.length === 1 ? searchResponse : {
        ...modelResponse(sections),
        usageMetadata: { promptTokenCount: 2608, candidatesTokenCount: 250, thoughtsTokenCount: 24 },
      });
    },
  });
  assert.deepEqual(await service(context, new AbortController().signal, (value) => Object.assign(metrics, value)), { text, researchedAt, demo: false });
  assert.deepEqual(metrics, { searchRequests: 1, searchResults: 1, modelRequests: 1, inputTokens: 2608, outputTokens: 250, thinkingTokens: 24 });
  assert.equal(requests.length, 2);
  const [[search, searchOptions], [model, modelOptions]] = requests;
  assert.equal(search.origin + search.pathname, "https://api.search.brave.com/res/v1/web/search");
  assert.equal(search.searchParams.get("q"), "Olsztyn warmińsko-mazurskie rynek nieruchomości inwestycje komunikacja");
  assert.equal(search.searchParams.get("freshness"), "py");
  assert.equal(search.searchParams.get("country"), "PL");
  assert.equal(searchOptions.headers["X-Subscription-Token"], "fake-search");
  assert.equal(model.href, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
  assert.equal(modelOptions.headers["x-goog-api-key"], "fake-model");
  assert.equal(modelOptions.redirect, "error");
  const body = JSON.parse(modelOptions.body);
  assert.deepEqual(body.contents[0].parts[1].inlineData, { mimeType: image.mime, data: image.data });
  const prompt = JSON.parse(body.contents[0].parts[0].text);
  assert.deepEqual(prompt.snippets, [{ title: "Inwestycje w Olsztynie", date: "2026-11-23", excerpt: "Tekst artykułu." }]);
  assert.equal(body.tools, undefined);
  assert.equal(body.generationConfig.responseMimeType, "application/json");
});

test("próba rezerwuje limit przed wywołaniem, zachowuje go po restarcie i zapisuje wyłącznie metryki", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ai-trial-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "usage.json");
  const signal = new AbortController().signal;
  const limit = parseTrialLimit("3");
  assert.throws(() => parseTrialLimit("12"), /uzgodnieniu/);
  let calls = 0;
  const generate = async (_input, _signal, record) => {
    calls += 1;
    const state = await readTrialSummary(path);
    assert.equal(state.reserved, calls);
    assert.equal(state.attempts.at(-1).state, "started");
    record({ searchRequests: 1, searchResults: 2, modelRequests: 1 });
    if (calls === 2) throw new Error("błąd po wysłaniu żądania");
    record({ inputTokens: 8000, outputTokens: 2000, thinkingTokens: 400 });
    return { text };
  };
  const run = () => limitTrialReport(generate, { limit, path });
  await assert.rejects(run()({ ...context, module: "gminy", map: null }, signal), /widok mapy/);
  await assert.rejects(run()({ ...context, map: { ...image, baseTiles: 0 } }, signal), /Podkład/);
  assert.equal((await readTrialSummary(path)).reserved, 0);
  await run()(context, signal);
  await assert.rejects(run()(context, signal), /błąd po wysłaniu/);
  await run()({ ...context, module: "dzialki" }, signal);
  await assert.rejects(run()(context, signal), { statusCode: 429 });
  await assert.rejects(limitTrialReport(generate, { limit: 6, path })(context, signal), /innego limitu/);
  assert.equal(calls, 3);
  const summary = await readTrialSummary(path);
  assert.equal(summary.remaining, 0);
  assert.equal(summary.missingUsage, 1);
  assert.equal(summary.knownUsd, 0.0318);
  assert.deepEqual(summary.attempts.map(({ state }) => state), ["ok", "failed", "ok"]);
  const stored = await readFile(path, "utf8");
  for (const privateValue of [context.location, context.facts[0], image.data, sections.map]) assert.ok(!stored.includes(privateValue));

  await writeFile(path, "niekompletny licznik", "utf8");
  await assert.rejects(run()(context, signal), /Nieczytelny licznik/);
  assert.equal(calls, 3);
});

test("błędne i puste wyszukiwanie kończy raport bez modelu, a odpowiedź ze źródłami blokuje eksport", async () => {
  for (const search of [Response.json({}, { status: 503 }), Response.json({})]) {
    let calls = 0;
    const service = createGeminiReport({ searchKey: "fake", modelKey: "fake", fetchImpl: async () => { calls += 1; return search; } });
    await assert.rejects(service(context, new AbortController().signal), /internetu|Wyszukiwanie/);
    assert.equal(calls, 1);
  }
  const service = createGeminiReport({ searchKey: "fake", modelKey: "fake",
    fetchImpl: async (url) => Response.json(new URL(url).host.startsWith("api.search")
      ? searchResponse : modelResponse({ ...sections, web: "Zob. [1]." })),
  });
  await assert.rejects(service(context, new AbortController().signal), /spoza formatu/);
});

test("lokalna trasa zwraca wyraźnie oznaczony przykład, odrzuca obce origin i niepoprawne dane", async (t) => {
  const server = createAiPreview();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const request = (body, from = origin) => fetch(origin + AI_REPORT_PATH, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: from }, body: JSON.stringify(body),
  });
  assert.equal((await request(context, "https://example.com")).status, 403);
  assert.equal((await request({ ...context, map: null })).status, 400);
  const result = await request(context);
  assert.equal(result.status, 200);
  const draft = await result.json();
  assert.equal(draft.demo, true);
  assert.equal(draft.researchedAt, undefined);
  assert.match(draft.text, /tekst dla widoku.*mapy/);
  assert.ok(canExportAiText(draft.text));
});

test("panel raportu uruchamia się z atrapą DOM, wymaga akceptacji po edycji i odrzuca przeterminowany szkic", async (t) => {
  const { document } = createFakeDom();
  const lifetime = new AbortController();
  t.mock.method(globalThis, "fetch", async () => Response.json({ text, demo: true }));
  const panel = mountAiReport(document.body, {
    module: "gminy", demo: true, lifetime: lifetime.signal, word: true,
    readContext: () => ({ location: context.location, searchArea: context.searchArea, mapNote: "Brak widoku.", facts: context.facts }),
  });
  const node = document.querySelector("[data-ai-report]");
  const checkbox = node.querySelector("input");
  const editor = node.querySelector("textarea");
  assert.equal(editor.parentElement.hidden, true);
  node.querySelector("button").click();
  await setImmediate();
  assert.equal(editor.value, text);
  assert.equal(panel.approved(), null);
  checkbox.checked = true;
  checkbox.dispatch("change");
  assert.match(panel.approved().lines[1], /Tekst przykładowy/);
  editor.value += " [1]";
  editor.dispatch("input");
  assert.equal(checkbox.checked, false);
  assert.equal(checkbox.disabled, true);
  assert.equal(panel.approved(), null);
  panel.invalidate();
  assert.equal(editor.parentElement.hidden, true);
  lifetime.abort();
});
