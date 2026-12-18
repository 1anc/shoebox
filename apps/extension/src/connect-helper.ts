/**
 * Runs on Shoebox's connect page only (spec 10). When the owner presses Connect,
 * the page passes the extension's new sign-in here, and this passes it to
 * the background, which checks it came from the address the owner chose.
 */
import { CONNECT_MESSAGE, CONNECTED_MESSAGE, type ConnectRequest } from "./lib/messages";

window.addEventListener("message", async (event: MessageEvent) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as { type?: unknown; session?: unknown } | null;
  if (data?.type !== CONNECT_MESSAGE) return;
  const request: ConnectRequest = { type: "connect-session", session: data.session };
  const answer = (await chrome.runtime.sendMessage(request)) as { ok?: boolean } | undefined;
  if (answer?.ok) window.postMessage({ type: CONNECTED_MESSAGE }, window.location.origin);
});
