import { describe, expect, it } from "vitest";
import { cleanCode, cleanEmail, signInProblem } from "../src/accounts";

describe("sign-in rules", () => {
  it("cleans emails and refuses ones that can't be emails", () => {
    expect(cleanEmail("  owner@example.COM ")).toBe("owner@example.com");
    expect(cleanEmail("owner@example")).toBeNull();
    expect(cleanEmail("not an email")).toBeNull();
  });

  it("accepts a 6-digit code typed with spaces or pasted with a dash", () => {
    expect(cleanCode("123 456")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
    expect(cleanCode("1234567")).toBeNull();
  });

  it("explains Supabase's errors in plain words", () => {
    expect(signInProblem("signup_disabled")).toBe("not-allowed");
    expect(signInProblem("over_email_send_rate_limit")).toBe("too-many");
    expect(signInProblem("otp_expired")).toBe("wrong-code");
    expect(signInProblem("something_new")).toBe("unknown");
  });
});
