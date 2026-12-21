import { describe, expect, it } from "vitest";
import type { AdminClient } from "@shoebox/db/as-owner";
import { STAND_IN_AI } from "@shoebox/core/ai";
import { aiSettingsFor } from "../lib/jobs/stand-in-ai";

/** An admin client whose one user carries the given AI mark. */
function adminWith(ai: unknown): AdminClient {
  return {
    auth: {
      admin: {
        getUserById: async () => ({ data: { user: { app_metadata: { ai } } }, error: null }),
      },
    },
  } as unknown as AdminClient;
}

const key = { GEMINI_API_KEY: "k" };

describe("which AI answers an owner's jobs", () => {
  it("gives the preview check's marked test account the stand-in on previews", async () => {
    const env = { ...key, VERCEL_ENV: "preview" };
    expect(await aiSettingsFor(adminWith("stand-in"), "u1", env)).toEqual(STAND_IN_AI);
  });

  it("gives everyone else the real AI", async () => {
    const env = { ...key, VERCEL_ENV: "preview" };
    expect((await aiSettingsFor(adminWith(undefined), "u1", env))?.provider).toBe("gemini");
  });

  it("never uses the stand-in on live, even for a marked account", async () => {
    const env = { ...key, VERCEL_ENV: "production" };
    expect((await aiSettingsFor(adminWith("stand-in"), "u1", env))?.provider).toBe("gemini");
  });
});
