import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AI_REPORT_PATH, MAP_IMAGE_LIMIT, validAiInput } from "../app/js/ai/contract.js";
import { createGeminiReport, demoGeminiReport } from "./ai-reports.mjs";
import { createStaticServer, readPort } from "./serve.mjs";
import { limitTrialReport, parseTrialLimit } from "./ai-trial.mjs";

const MAX_BODY = MAP_IMAGE_LIMIT + 32_000;

function json(response, code, value) {
  if (response.destroyed) return;
  response.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

async function readInput(request) {
  const chunks = [];
  let bytes = 0;
  if (Number(request.headers["content-length"]) > MAX_BODY) return null;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > MAX_BODY) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { return null; }
}

export function createAiPreview({ liveReport, dayLimit = 12 } = {}) {
  const demo = !liveReport;
  let busy = false;
  let day = "";
  let sent = 0;
  let lastRun = 0;
  return createStaticServer({
    async handleRequest(request, response) {
      if (request.url !== AI_REPORT_PATH) return false;
      const host = request.headers.host;
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host ?? "")
        || request.headers.origin !== "http://" + host) {
        json(response, 403, { error: "Otwórz podgląd lokalny i użyj przycisku w aplikacji." });
        return true;
      }
      if (request.method !== "POST" || request.headers["content-type"] !== "application/json") {
        json(response, 405, { error: "Metoda lub format niedozwolony." });
        return true;
      }
      if (busy || (!demo && Date.now() - lastRun < 3000)) {
        json(response, 429, { error: "Trwa obsługa innego raportu. Spróbuj za chwilę." });
        return true;
      }
      busy = true;
      const canceled = new AbortController();
      response.once("close", () => canceled.abort());
      try {
        const input = await readInput(request);
        if (!validAiInput(input)) json(response, 400, { error: "Sprawdź lokalizację, dane i zapis widoku mapy." });
        else if (input.demo && !demo) json(response, 400, { error: "Dane przykładowe wymagają demonstracyjnego serwera raportów." });
        else if (demo) json(response, 200, await demoGeminiReport(input));
        else {
          const today = new Date().toISOString().slice(0, 10);
          if (today !== day) { day = today; sent = 0; }
          if (sent >= dayLimit) json(response, 429, { error: "Wyczerpano limit raportów dla tego uruchomienia." });
          else {
            canceled.signal.throwIfAborted();
            sent += 1;
            lastRun = Date.now();
            json(response, 200, await liveReport(input, canceled.signal));
          }
        }
      } catch (error) {
        json(response, [400, 429].includes(error.statusCode) ? error.statusCode : 502, { error: error.message });
      } finally {
        busy = false;
      }
      return true;
    },
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const port = readPort(args.includes("--port") || args.some((arg) => arg.startsWith("--port=")) ? args : ["8091"]);
  const trial = args.find((arg) => arg.startsWith("--trial-limit"));
  const trialLimit = trial ? parseTrialLimit(trial.split("=")[1]) : null;
  if (trialLimit && !args.includes("--live")) throw new Error("Rejestrowana próba wymaga uruchomienia z --live.");
  let liveReport;
  if (args.includes("--live")) {
    const { AI_BRAVE_SEARCH_KEY: searchKey, AI_GEMINI_KEY: modelKey } = process.env;
    liveReport = createGeminiReport({ searchKey, modelKey });
    if (trialLimit) liveReport = limitTrialReport(liveReport, { limit: trialLimit });
  }
  const server = createAiPreview({ liveReport });
  server.requestTimeout = 20_000;
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Podgląd AI (${liveReport ? "dostawcy" : "przykład"}): http://127.0.0.1:${port}/\n`);
  });
}
