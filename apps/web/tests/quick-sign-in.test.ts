import { describe, expect, it } from "vitest";
import { quickSignInEmail } from "../lib/preview/quick-sign-in";

describe("quick sign-in on previews (spec 10, Issue #119)", () => {
  const email = "someone@example.com";

  it("is offered on a preview with the preview email set", () => {
    expect(quickSignInEmail({ VERCEL_ENV: "preview", PREVIEW_SIGN_IN_EMAIL: email })).toBe(email);
  });

  it("is never offered on live, even if the email were set there by mistake", () => {
    expect(quickSignInEmail({ VERCEL_ENV: "production", PREVIEW_SIGN_IN_EMAIL: email })).toBeNull();
  });

  it("is not offered on a developer's computer", () => {
    expect(quickSignInEmail({ PREVIEW_SIGN_IN_EMAIL: email })).toBeNull();
    expect(
      quickSignInEmail({ VERCEL_ENV: "development", PREVIEW_SIGN_IN_EMAIL: email }),
    ).toBeNull();
  });

  it("is not offered on a preview without the email", () => {
    expect(quickSignInEmail({ VERCEL_ENV: "preview" })).toBeNull();
    expect(quickSignInEmail({ VERCEL_ENV: "preview", PREVIEW_SIGN_IN_EMAIL: "  " })).toBeNull();
    expect(
      quickSignInEmail({ VERCEL_ENV: "preview", PREVIEW_SIGN_IN_EMAIL: "not-an-email" }),
    ).toBeNull();
  });

  it("tidies the email", () => {
    expect(
      quickSignInEmail({ VERCEL_ENV: "preview", PREVIEW_SIGN_IN_EMAIL: " Someone@Example.com " }),
    ).toBe(email);
  });
});
