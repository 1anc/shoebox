// Checks that the sign-in settings sent to Supabase match supabase/config.jsonc.
// Run: node --test supabase/tests/*.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { authSettings, parseJsonc } from "../push-auth-settings.mjs";

const config = parseJsonc(readFileSync(new URL("../config.jsonc", import.meta.url), "utf8"));
const settings = authSettings(config);

test("reads JSONC without breaking links that contain //", () => {
  assert.deepEqual(parseJsonc('{ "a": "https://x.y/**", // note\n "b": [1,], /* c */ }'), {
    a: "https://x.y/**",
    b: [1],
  });
});

test("keeps Shoebox invite-only, with email sign-in on", () => {
  assert.equal(settings.disable_signup, true);
  assert.equal(settings.external_email_enabled, true);
  assert.equal(settings.external_anonymous_users_enabled, false);
});

test("leaves Supabase's built-in sign-in email alone until there's an email sender (Issue #63)", () => {
  assert.equal("mailer_templates_magic_link_content" in settings, false);
  assert.equal(settings.mailer_otp_length, 6);
});

test("sends our sign-in email, with the link and the code, once config.jsonc has one", () => {
  const withEmail = structuredClone(config);
  withEmail.auth.email.template = {
    magic_link: { subject: "Sign in", content_path: "./supabase/templates/sign-in.html" },
  };
  const content = authSettings(withEmail).mailer_templates_magic_link_content;
  assert.match(content, /\{\{ \.Token \}\}/);
  assert.match(content, /token_hash=\{\{ \.TokenHash \}\}/);
});

test("allows sign-in links back to live, previews and localhost", () => {
  assert.equal(settings.site_url, "https://bookmarking-app-one.vercel.app");
  for (const url of ["https://bookmarking-app-one.vercel.app/**", "http://localhost:3000/**"]) {
    assert.ok(settings.uri_allow_list.split(",").includes(url));
  }
  assert.equal(settings.smtp_max_frequency, 60);
});
