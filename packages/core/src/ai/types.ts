/**
 * Shapes shared by the one AI client (architecture pattern 2) and the tasks
 * that use it. A task is a fixed instruction, a prompt built from its input,
 * the JSON shape the answer must have, and a check that turns the raw answer
 * into typed output. AI has no tools and returns only this fixed format
 * (architecture pattern 12).
 */

/** A JSON Schema, kept to the keywords both Gemini and Claude accept. */
export type JsonSchema = { [key: string]: unknown };

export type AiTask<Input, Output> = {
  /** Short name used in logs and in the daily budget, such as "suggest_categories". */
  name: string;
  /** What the model is for. Fixed text, so it never contains saved content. */
  instructions: string;
  /** The request for one input. Saved content goes here, clearly marked as data. */
  prompt: (input: Input) => string;
  /** The JSON shape the answer must have. */
  schema: JsonSchema;
  /**
   * Turns the parsed answer into typed output, or throws AiError("bad_output").
   * Every task checks its answer: the model's schema support is a help, not a guarantee.
   */
  check: (answer: unknown, input: Input) => Output;
  /** Upper limit on the answer's length. Defaults to 1,024 tokens. */
  maxOutputTokens?: number;
  /**
   * A fixed, plausible raw answer for the stand-in AI, which answers the
   * preview check's test account so test runs don't use up the real AI's
   * daily allowance. It goes through check() like a real answer.
   */
  standIn?: (input: Input) => unknown;
};

export type AiResult<Output> = {
  output: Output;
  /** Which provider and model answered (spec: every AI suggestion records its model). */
  provider: AiProviderName;
  model: string;
};

/** "stand-in" answers without calling any AI: only for the preview check's test account. */
export type AiProviderName = "gemini" | "stand-in";

export type AiErrorKind =
  /** No key or model set. The job should wait rather than fail. */
  | "not_configured"
  /** The provider asked us to slow down. Try again at retryAt. */
  | "rate_limited"
  /** Today's budget is used up. Try again at retryAt. */
  | "budget_spent"
  /** The answer wasn't in the agreed shape, or was blocked. */
  | "bad_output"
  /** Anything else: network, server error, wrong key. */
  | "failed";

export class AiError extends Error {
  readonly kind: AiErrorKind;
  /** For rate_limited and budget_spent: the earliest sensible time to try again. */
  readonly retryAt?: Date;

  constructor(kind: AiErrorKind, message: string, retryAt?: Date) {
    super(message);
    this.name = "AiError";
    this.kind = kind;
    this.retryAt = retryAt;
  }
}

/**
 * Counts AI calls per owner per day (architecture pattern 1: "the AI client
 * keeps a daily budget"). The worker passes one backed by the database; tests
 * pass memoryBudget().
 */
export type AiBudget = {
  /** Takes one call from today's budget. Returns false when none are left. */
  take: (task: string) => Promise<boolean>;
};
