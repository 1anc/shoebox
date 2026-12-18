export { POST } from "@/app/api/extension/session/route";

/*
 * Keeps the Android app signed in: swaps its refresh token for a fresh
 * session. The same call as the Vivaldi extension's (spec 10); each app has
 * its own sign-in, so the two never share a refresh token.
 */
