// Sends Shoebox's sign-in settings from supabase/config.jsonc to a Supabase
// project, through Supabase's Management API (PATCH /v1/projects/{ref}/config/auth).
//
// Why not "supabase config push"? It first reads every setting of the project
// (database, storage, network...), which needs a token that can read all of
// them. This sends only the sign-in settings, so the token only needs
// "Auth config: read and write".
//
// Usage: SUPABASE_ACCESS_TOKEN=... node supabase/push-auth-settings.mjs <project-ref>
// Add --dry-run to print what would be sent, without sending it.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Removes // and /* *\/ comments and trailing commas, leaving strings alone. */
export function parseJsonc(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
    } else {
      out += c;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

function seconds(value) {
  const match = /^(\d+)(s|m|h)?$/.exec(String(value));
  if (!match) throw new Error(`Can't read the time "${value}"`);
  return Number(match[1]) * { s: 1, m: 60, h: 3600 }[match[2] ?? "s"];
}

/** Turns config.jsonc's "auth" section into the Management API's field names. */
export function authSettings(config) {
  const auth = config.auth;
  const email = auth.email;
  const magicLink = email.template?.magic_link;
  return {
    site_url: auth.site_url,
    uri_allow_list: auth.additional_redirect_urls.join(","),
    disable_signup: !auth.enable_signup,
    external_anonymous_users_enabled: auth.enable_anonymous_sign_ins,
    external_email_enabled: email.enabled,
    mailer_autoconfirm: !email.enable_confirmations,
    mailer_otp_length: email.otp_length,
    mailer_otp_exp: email.otp_expiry,
    smtp_max_frequency: seconds(email.max_frequency),
    // Our own sign-in email, only when config.jsonc has one (it needs an email sender).
    ...(magicLink && {
      mailer_subjects_magic_link: magicLink.subject,
      mailer_templates_magic_link_content: readFileSync(
        resolve(root, magicLink.content_path),
        "utf8",
      ),
    }),
  };
}

async function main() {
  const ref = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");
  if (!ref || ref.startsWith("--"))
    throw new Error(
      "Give the project ref, for example: node supabase/push-auth-settings.mjs abcd1234",
    );
  const config = parseJsonc(readFileSync(resolve(root, "supabase/config.jsonc"), "utf8"));
  const body = authSettings(config);
  console.log(`Sign-in settings for ${ref}: ${Object.keys(body).join(", ")}`);
  if (dryRun) {
    const shown = body.mailer_templates_magic_link_content
      ? { ...body, mailer_templates_magic_link_content: "(template file)" }
      : body;
    console.log(JSON.stringify(shown, null, 2));
    return;
  }
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error("SUPABASE_ACCESS_TOKEN is not set");
  // The email's wording goes separately: Supabase only accepts it from a
  // project with its own email sender (SMTP), and the rules shouldn't wait for that.
  const { mailer_subjects_magic_link, mailer_templates_magic_link_content, ...rules } = body;
  await patchAuth(ref, token, rules);
  console.log("Sign-in rules saved.");
  if (!mailer_templates_magic_link_content) {
    console.log("No sign-in email in config.jsonc: Supabase's built-in one is used.");
    return;
  }
  await patchAuth(ref, token, { mailer_subjects_magic_link, mailer_templates_magic_link_content });
  console.log("Sign-in email saved.");
}

async function patchAuth(ref, token, body) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.ok) return;
  // Only Supabase's error message is shown: the full answer can hold settings.
  const text = await response.text();
  let message = text.slice(0, 500);
  try {
    message = JSON.stringify(JSON.parse(text).message ?? JSON.parse(text));
  } catch {}
  throw new Error(
    `Supabase refused ${Object.keys(body).join(", ")} (${response.status}): ${message}`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
