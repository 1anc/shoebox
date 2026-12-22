/**
 * The one AI client (architecture pattern 2). Every AI call in Shoebox goes
 * through runAi(): it picks the provider and model from one setting, keeps
 * the daily budget, waits out short rate limits, checks the answer and
 * returns typed output together with the model that produced it.
 *
 * Settings (environment variables, see .env.example):
 * - AI_PROVIDER: "gemini" (the only one so far; Claude Haiku is the planned paid fallback)
 * - AI_MODEL: the model name; defaults to DEFAULT_MODEL below
 * - GEMINI_API_KEY: the key from Google AI Studio (secret)
 *
 * STAND_IN_AI replaces the real AI with each task's fixed stand-in answer. The
 * worker uses it only for the preview check's test account, never on live, so
 * test runs don't use up the daily allowance that live and previews depend on.
 */
import { callGemini } from "./gemini";
import { AiError, type AiBudget, type AiProviderName, type AiResult, type AiTask } from "./types";

/** Gemini 3.5 Flash-Lite: Google's current low-cost model (docs/decisions.md, 2026-12-15). */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** A rate limit shorter than this is waited out inside the call; a longer one goes back to the job queue. */
const MAX_INLINE_WAIT_MS = 20_000;
/** Tries per call, counting the first. */
const MAX_TRIES = 3;

export type AiSettings = {
  provider: AiProviderName;
  model: string;
  apiKey: string;
};

/** Settings for the stand-in AI: no key, no network, instant fixed answers. */
export const STAND_IN_AI: AiSettings = { provider: "stand-in", model: "stand-in", apiKey: "" };

/** Reads the AI settings from the environment. Returns null when AI isn't set up. */
export function aiSettings(
  env: Record<string, string | undefined> = process.env,
): AiSettings | null {
  const provider = env.AI_PROVIDER?.trim() || "gemini";
  if (provider !== "gemini") return null;
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return { provider, model: env.AI_MODEL?.trim() || DEFAULT_MODEL, apiKey };
}

export type RunAiOptions = {
  settings: AiSettings | null;
  budget: AiBudget;
  /** For tests. */
  fetch?: typeof fetch;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
};

export async function runAi<I, O>(
  task: AiTask<I, O>,
  input: I,
  options: RunAiOptions,
): Promise<AiResult<O>> {
  const { settings, budget } = options;
  const now = options.now ?? (() => new Date());
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  if (!settings) throw new AiError("not_configured", "AI isn't set up yet (no GEMINI_API_KEY)");

  if (!(await budget.take(task.name))) {
    throw new AiError("budget_spent", "Today's AI budget is used up", startOfNextDay(now()));
  }

  if (settings.provider === "stand-in") {
    if (!task.standIn) throw new AiError("not_configured", `${task.name} has no stand-in answer`);
    console.info(`AI ${task.name} answered by the stand-in`);
    return {
      output: task.check(task.standIn(input), input),
      provider: "stand-in",
      model: "stand-in",
    };
  }

  for (let attempt = 1; ; attempt++) {
    try {
      const { answer, model } = await callGemini(task, input, {
        apiKey: settings.apiKey,
        model: settings.model,
        fetch: options.fetch ?? fetch,
        now,
      });
      // Logs keep the task and model, never the saved content (architecture pattern 12).
      console.info(`AI ${task.name} answered by ${settings.provider} ${model}`);
      return { output: task.check(answer, input), provider: settings.provider, model };
    } catch (err) {
      if (!(err instanceof AiError) || attempt >= MAX_TRIES) throw err;
      const wait = waitBeforeRetry(err, now());
      if (wait === null) throw err;
      await sleep(wait);
    }
  }
}

/** How long to wait before trying again inside the same call, or null to give up now. */
function waitBeforeRetry(err: AiError, now: Date): number | null {
  if (err.kind === "rate_limited") {
    const wait = (err.retryAt?.getTime() ?? Infinity) - now.getTime();
    return wait <= MAX_INLINE_WAIT_MS ? Math.max(wait, 0) : null;
  }
  // A server hiccup or network blip is worth one more quick try. A wrong
  // answer isn't retried here: the job queue retries it later.
  if (err.kind === "failed") return 2_000;
  return null;
}

/** Midnight UTC after now: when the daily budget starts again. */
export function startOfNextDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** A budget kept in memory, for tests and scripts. */
export function memoryBudget(perDay: number): AiBudget & { used: number } {
  const state = {
    used: 0,
    async take() {
      if (state.used >= perDay) return false;
      state.used++;
      return true;
    },
  };
  return state;
}
