import { mkdir, open, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AI_MODULES } from "../app/js/ai/contract.js";
import { replaceBudgetFile } from "./smoke-budget.mjs";

const defaultPath = fileURLToPath(new URL("../.local-results/ai-live-trial/usage.json", import.meta.url));
const limits = [3, 6];
const rates = { search: 0.005, input: 0.30 / 1_000_000, output: 2.50 / 1_000_000 };

export function parseTrialLimit(value) {
  if (!["3", "6"].includes(value)) throw new Error("Po uzgodnieniu budżetu podaj --trial-limit=3 albo --trial-limit=6.");
  return Number(value);
}

async function readTrials(path) {
  try {
    const value = JSON.parse(await readFile(path, "utf8"));
    if (value.version === 1 && limits.includes(value.limit) && Array.isArray(value.attempts)
        && value.attempts.length <= value.limit && value.attempts.every((attempt) =>
          Object.hasOwn(AI_MODULES, attempt?.module) && ["started", "ok", "failed"].includes(attempt.state))) return value;
  } catch (error) {
    if (error.code === "ENOENT") return null;
  }
  throw new Error("Nieczytelny licznik próby. Raporty są wstrzymane.");
}

async function writeTrials(path, trials) {
  const temporary = path + ".tmp";
  await writeFile(temporary, JSON.stringify(trials, null, 2) + "\n", "utf8");
  await replaceBudgetFile(temporary, path);
}

export function limitTrialReport(generate, { limit, path = defaultPath }) {
  if (!limits.includes(limit)) throw new Error("Brak uzgodnionego limitu próby.");
  return async (input, signal) => {
    if (!input.map) throw Object.assign(new Error("Do próby z dostawcami dołącz zapisany widok mapy."), { statusCode: 400 });
    const { baseTiles } = input.map;
    if (!Number.isSafeInteger(baseTiles) || baseTiles < 1) {
      throw Object.assign(new Error("Podkład nie jest czytelny w zapisanym kadrze. Zmień podkład i spróbuj ponownie."), { statusCode: 400 });
    }
    await mkdir(dirname(path), { recursive: true });
    const lockPath = path + ".lock";
    const lock = await open(lockPath, "wx").catch(() => {
      throw new Error("Trwa próba lub licznik jest zablokowany. Nie wysłano raportu.");
    });
    try {
      const trials = await readTrials(path) ?? { version: 1, limit, attempts: [] };
      if (trials.limit !== limit) throw new Error("Licznik jest przypisany do innego limitu próby.");
      if (trials.attempts.length >= limit) throw Object.assign(new Error("Wykorzystano cały budżet prób."), { statusCode: 429 });
      signal.throwIfAborted();
      const start = Date.now();
      const attempt = {
        state: "started", at: new Date(start).toISOString(), module: input.module, baseTiles,
      };
      trials.attempts.push(attempt);
      await writeTrials(path, trials);

      try {
        signal.throwIfAborted();
        const result = await generate(input, signal, (metrics) => Object.assign(attempt, metrics));
        attempt.state = "ok";
        return result;
      } catch (error) {
        attempt.state = "failed";
        throw error;
      } finally {
        attempt.elapsedMs = Date.now() - start;
        await writeTrials(path, trials);
      }
    } finally {
      await lock.close();
      await rm(lockPath);
    }
  };
}

export async function readTrialSummary(path = defaultPath) {
  const trials = await readTrials(path);
  if (!trials) return { reserved: 0, knownUsd: 0, missingUsage: 0, attempts: [] };
  const cost = (attempt) => (attempt.searchRequests ?? 0) * rates.search
    + (attempt.inputTokens ?? 0) * rates.input
    + ((attempt.outputTokens ?? 0) + (attempt.thinkingTokens ?? 0)) * rates.output;
  const missingUsage = trials.attempts.filter((attempt) => attempt.state === "started"
    || (attempt.modelRequests && (!Number.isInteger(attempt.inputTokens) || !Number.isInteger(attempt.outputTokens)))).length;
  return {
    limit: trials.limit, reserved: trials.attempts.length, remaining: trials.limit - trials.attempts.length,
    knownUsd: Number(trials.attempts.reduce((sum, attempt) => sum + cost(attempt), 0).toFixed(6)),
    missingUsage, attempts: trials.attempts,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await readTrialSummary(), null, 2) + "\n");
}
