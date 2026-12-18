import { json, readBody, text } from "@/lib/extension/auth";
import { phoneSession } from "@/lib/phone/session";

/**
 * The Android app swaps the one-time token from its connect link for its own
 * sign-ins (spec 10). The token itself is the proof: it works once, within
 * the hour, and only for the person who tapped Connect.
 */
export async function POST(request: Request) {
  const token = text((await readBody(request))?.token, 200);
  if (!token) return json({ error: "This connect link is incomplete. Tap Connect again." }, 400);
  const session = await phoneSession(token);
  if ("error" in session) return json(session, 401);
  return json(session);
}
