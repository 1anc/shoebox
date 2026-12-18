import { describe, expect, it } from "vitest";
import type { AdminClient } from "@shoebox/db/as-owner";
import { isJobClockCall, liveWorkerAddress } from "../lib/jobs/clock";

/** A stand-in database that knows one secret. */
function fakeAdmin(secret: string) {
  const asked: unknown[] = [];
  const admin = {
    rpc: async (name: string, args: { token: string }) => {
      asked.push([name, args]);
      return { data: args.token === secret, error: null };
    },
  };
  return { admin: admin as unknown as AdminClient, asked };
}

describe("the job clock (Issue #61)", () => {
  it("lets only the live app give the clock its address", () => {
    const production = {
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "bookmarking-app-one.vercel.app",
    };
    expect(liveWorkerAddress(production)).toBe(
      "https://bookmarking-app-one.vercel.app/api/jobs/run",
    );
    expect(liveWorkerAddress({ ...production, VERCEL_ENV: "preview" })).toBeNull();
    expect(liveWorkerAddress({ VERCEL_ENV: "production" })).toBeNull();
    expect(liveWorkerAddress({})).toBeNull();
  });

  it("accepts only calls with the database's secret", async () => {
    const secret = "a".repeat(64);
    const { admin, asked } = fakeAdmin(secret);
    expect(await isJobClockCall(admin, `Bearer ${secret}`)).toBe(true);
    expect(await isJobClockCall(admin, "Bearer wrong")).toBe(false);
    expect(await isJobClockCall(admin, secret)).toBe(false);
    expect(await isJobClockCall(admin, null)).toBe(false);
    // Calls without "Bearer" never reach the database.
    expect(asked).toHaveLength(2);
  });
});
