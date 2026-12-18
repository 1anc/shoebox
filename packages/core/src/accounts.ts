/**
 * The accounts module (architecture: sign-in, profiles, invites). This part
 * holds the rules of the sign-in screen, kept free of Next.js and Supabase so
 * they can be tested on their own and reused by the Android app.
 */

/** How many digits the emailed sign-in code has (supabase/config.jsonc otp_length). */
export const CODE_LENGTH = 6;

/** Trims and lower-cases an email; null when it can't be an email. */
export function cleanEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** Keeps only the digits of a typed or pasted code; null unless it has exactly 6. */
export function cleanCode(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  return digits.length === CODE_LENGTH ? digits : null;
}

/** Things that can go wrong while signing in, each with a plain-English message. */
export type SignInProblem =
  "bad-email" | "bad-code" | "not-allowed" | "too-many" | "wrong-code" | "not-set-up" | "unknown";

export const signInMessages: Record<SignInProblem, string> = {
  "bad-email": "That doesn't look like an email address.",
  "bad-code": `The code has ${CODE_LENGTH} digits. Check the email and try again.`,
  "not-allowed": "This email can't sign in to this Shoebox. Ask its owner for an invite.",
  "too-many":
    "Too many sign-in emails in the last hour. Use the link in the last email, or try again later.",
  "wrong-code": "That code didn't work. It may have expired: send a new one.",
  "not-set-up": "Sign-in isn't set up on this copy of Shoebox yet.",
  unknown: "Something went wrong while signing in. Try again in a minute.",
};

/** Turns a Supabase Auth error code into one of the problems above. */
export function signInProblem(code: string | undefined): SignInProblem {
  switch (code) {
    case "signup_disabled":
    case "otp_disabled":
    case "user_not_found":
      return "not-allowed";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "too-many";
    case "otp_expired":
    case "bad_jwt":
      return "wrong-code";
    default:
      return "unknown";
  }
}
