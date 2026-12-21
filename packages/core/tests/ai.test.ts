import { describe, expect, it, vi } from "vitest";
import {
  AiError,
  aiSettings,
  DEFAULT_MODEL,
  memoryBudget,
  runAi,
  STAND_IN_AI,
  startOfNextDay,
  type AiTask,
} from "../src/ai";

/** A tiny task: the answer must be { word: string }. */
const echo: AiTask<string, string> = {
  name: "echo",
  instructions: "Repeat the word.",
  prompt: (word) => `Word: ${word}`,
  schema: { type: "object", properties: { word: { type: "string" } }, required: ["word"] },
  check: (answer) => {
    const word = (answer as { word?: unknown })?.word;
    if (typeof word !== "string") throw new AiError("bad_output", "no word");
    return word;
  },
};

const settings = { provider: "gemini" as const, model: "gemini-test", apiKey: "test-key" };
const now = () => new Date("2026-12-15T10:00:00Z");

function answer(json: unknown, extra: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] }, finishReason: "STOP" }],
      modelVersion: "gemini-test-001",
      ...extra,
    }),
    { status: 200 },
  );
}

function rateLimited(retryDelay?: string) {
  const details = retryDelay
    ? [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay }]
    : [];
  return new Response(JSON.stringify({ error: { code: 429, message: "quota", details } }), {
    status: 429,
  });
}

function run(fetchMock: typeof fetch, budget = memoryBudget(10)) {
  return runAi(echo, "sourdough", {
    settings,
    budget,
    fetch: fetchMock,
    now,
    sleep: async () => {},
  });
}

describe("AI settings", () => {
  it("needs a key, and defaults to Gemini Flash-Lite", () => {
    expect(aiSettings({})).toBeNull();
    expect(aiSettings({ GEMINI_API_KEY: "k" })).toEqual({
      provider: "gemini",
      model: DEFAULT_MODEL,
      apiKey: "k",
    });
    expect(aiSettings({ GEMINI_API_KEY: "k", AI_MODEL: "gemini-other" })?.model).toBe(
      "gemini-other",
    );
  });

  it("refuses a provider it doesn't know", () => {
    expect(aiSettings({ GEMINI_API_KEY: "k", AI_PROVIDER: "other" })).toBeNull();
  });
});

describe("runAi", () => {
  it("sends the task as JSON-only and returns checked output with the model used", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => answer({ word: "sourdough" }));
    const result = await run(fetchMock);
    expect(result).toEqual({ output: "sourdough", provider: "gemini", model: "gemini-test-001" });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/models/gemini-test:generateContent");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(init?.body));
    expect(body.systemInstruction.parts[0].text).toBe("Repeat the word.");
    expect(body.contents[0].parts[0].text).toBe("Word: sourdough");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toEqual(echo.schema);
  });

  it("waits when AI isn't set up, without calling anyone", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    await expect(
      runAi(echo, "x", { settings: null, budget: memoryBudget(1), fetch: fetchMock }),
    ).rejects.toMatchObject({
      kind: "not_configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops at the daily budget and says when it starts again", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => answer({ word: "a" }));
    const budget = memoryBudget(1);
    await run(fetchMock, budget);
    await expect(run(fetchMock, budget)).rejects.toMatchObject({
      kind: "budget_spent",
      retryAt: new Date("2026-12-16T00:00:00Z"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("waits out a short rate limit and tries again", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(rateLimited("5s"))
      .mockResolvedValueOnce(answer({ word: "ok" }));
    await expect(run(fetchMock)).resolves.toMatchObject({ output: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("hands a long rate limit back to the job queue with a retry time", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => rateLimited("120s"));
    await expect(run(fetchMock)).rejects.toMatchObject({
      kind: "rate_limited",
      retryAt: new Date("2026-12-15T10:02:00Z"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("waits an hour when a rate limit gives no time", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => rateLimited());
    await expect(run(fetchMock)).rejects.toMatchObject({
      retryAt: new Date("2026-12-15T11:00:00Z"),
    });
  });

  it("tries once more after a server error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(answer({ word: "ok" }));
    await expect(run(fetchMock)).resolves.toMatchObject({ output: "ok" });
  });

  it("refuses answers that aren't in the agreed shape", async () => {
    await expect(run(vi.fn<typeof fetch>(async () => answer({ other: 1 })))).rejects.toMatchObject({
      kind: "bad_output",
    });
    const notJson = new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "hello" }] }, finishReason: "STOP" }],
      }),
    );
    await expect(run(vi.fn<typeof fetch>(async () => notJson))).rejects.toMatchObject({
      kind: "bad_output",
    });
    const cutOff = answer({ word: "x" }, {});
    const cut = JSON.parse(await cutOff.text());
    cut.candidates[0].finishReason = "MAX_TOKENS";
    await expect(
      run(vi.fn<typeof fetch>(async () => new Response(JSON.stringify(cut)))),
    ).rejects.toMatchObject({
      kind: "bad_output",
    });
  });

  it("refuses a blocked request", async () => {
    const blocked = new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }));
    await expect(run(vi.fn<typeof fetch>(async () => blocked))).rejects.toMatchObject({
      kind: "bad_output",
    });
  });

  it("counts the next day from midnight UTC", () => {
    expect(startOfNextDay(new Date("2026-12-31T23:59:00Z")).toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });
});

describe("daily budget per person", () => {
  it("counts calls per day and stops at the limit", async () => {
    const { ownerBudget } = await import("../src/ai/budget");
    const { fakeOwnerDb } = await import("./helpers/fake-owner-db");
    const tables: Record<string, Record<string, unknown>[]> = { ai_usage: [] };
    let today = new Date("2026-12-15T10:00:00Z");
    const budget = ownerBudget(fakeOwnerDb(tables), 2, () => today);
    expect(await budget.take("x")).toBe(true);
    expect(await budget.take("x")).toBe(true);
    expect(await budget.take("x")).toBe(false);
    today = new Date("2026-12-16T00:01:00Z");
    expect(await budget.take("x")).toBe(true);
    expect(tables.ai_usage).toMatchObject([
      { day: "2026-12-15", calls: 2 },
      { day: "2026-12-16", calls: 1 },
    ]);
  });

  it("reads the limit from AI_DAILY_BUDGET", async () => {
    const { dailyBudgetFrom, DEFAULT_DAILY_BUDGET } = await import("../src/ai/budget");
    expect(dailyBudgetFrom({})).toBe(DEFAULT_DAILY_BUDGET);
    expect(dailyBudgetFrom({ AI_DAILY_BUDGET: "50" })).toBe(50);
    expect(dailyBudgetFrom({ AI_DAILY_BUDGET: "lots" })).toBe(DEFAULT_DAILY_BUDGET);
  });
});

describe("the stand-in AI", () => {
  const withStandIn: AiTask<string, string> = { ...echo, standIn: (word) => ({ word }) };

  it("answers from the task's stand-in without calling any AI", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const budget = memoryBudget(10);
    const result = await runAi(withStandIn, "sourdough", {
      settings: STAND_IN_AI,
      budget,
      fetch: fetchMock,
    });
    expect(result).toEqual({ output: "sourdough", provider: "stand-in", model: "stand-in" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(budget.used).toBe(1);
  });

  it("refuses a task without a stand-in answer, so it waits instead of inventing one", async () => {
    await expect(
      runAi(echo, "sourdough", { settings: STAND_IN_AI, budget: memoryBudget(10) }),
    ).rejects.toMatchObject({ kind: "not_configured" });
  });
});
