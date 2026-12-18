/**
 * Gemini, through its REST API (no extra library). Used only by client.ts.
 * Docs: https://ai.google.dev/gemini-api/docs/generate-content/structured-output
 */
import { AiError, type AiTask } from "./types";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** One call takes at most this long, so a stuck call can't hold up the worker. */
const TIMEOUT_MS = 30_000;

export type GeminiAnswer = { answer: unknown; model: string };

export async function callGemini<I, O>(
  task: AiTask<I, O>,
  input: I,
  options: { apiKey: string; model: string; fetch: typeof fetch; now: () => Date },
): Promise<GeminiAnswer> {
  const response = await options
    .fetch(`${ENDPOINT}/${encodeURIComponent(options.model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": options.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: task.instructions }] },
        contents: [{ role: "user", parts: [{ text: task.prompt(input) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: task.schema,
          maxOutputTokens: task.maxOutputTokens ?? 1024,
          // Steady answers: the same bookmark should get the same suggestions.
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    .catch((err: unknown) => {
      throw new AiError("failed", `Couldn't reach Gemini: ${errorText(err)}`);
    });

  const body = (await response.json().catch(() => null)) as GeminiResponse | null;

  if (response.status === 429) {
    throw new AiError(
      "rate_limited",
      "Gemini asked us to slow down",
      retryTime(body, options.now()),
    );
  }
  if (!response.ok) {
    const reason = body?.error?.message ?? response.statusText;
    throw new AiError("failed", `Gemini answered ${response.status}: ${reason}`);
  }

  const candidate = body?.candidates?.[0];
  if (body?.promptFeedback?.blockReason || !candidate) {
    throw new AiError(
      "bad_output",
      `Gemini gave no answer (${body?.promptFeedback?.blockReason ?? "empty"})`,
    );
  }
  if (candidate.finishReason && candidate.finishReason !== "STOP") {
    throw new AiError("bad_output", `Gemini stopped early (${candidate.finishReason})`);
  }
  const text = (candidate.content?.parts ?? []).map((part) => part.text ?? "").join("");
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new AiError("bad_output", "Gemini's answer wasn't JSON");
  }
  return { answer, model: body.modelVersion || options.model };
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
  error?: { message?: string; details?: { "@type"?: string; retryDelay?: string }[] };
};

/**
 * When to try again after a 429. Gemini says how long to wait in a RetryInfo
 * detail ("17s"). Without one, wait an hour: free daily limits reset once a day.
 */
export function retryTime(body: GeminiResponse | null, now: Date): Date {
  const info = body?.error?.details?.find((d) => d["@type"]?.endsWith("google.rpc.RetryInfo"));
  const seconds = Number.parseFloat(info?.retryDelay ?? "");
  const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60 * 60_000;
  return new Date(now.getTime() + wait);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
