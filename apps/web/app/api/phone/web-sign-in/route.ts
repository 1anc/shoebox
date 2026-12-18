import { extensionAuth as bearerAuth, json } from "@/lib/extension/auth";
import { oneTimeToken } from "@/lib/phone/session";

/**
 * Signs the Android app's web view in again (spec 10): if the library ever
 * shows the sign-in screen inside the app, where an emailed link can't
 * reach, the app asks for a one-time token for its own person here.
 */
export async function POST(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const { data } = await auth.supabase.auth.getUser();
  if (!data.user?.email) return json({ error: "signed-out" }, 401);
  const token = await oneTimeToken(data.user.email);
  if (typeof token !== "string") return json(token, 503);
  return json({ webTokenHash: token });
}
