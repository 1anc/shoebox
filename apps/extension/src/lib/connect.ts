import { cleanAddress } from "./session";

/** The helper that takes the sign-in from the connect page. */
const HELPER_ID = "connect-helper";

/**
 * Starts connecting to the Shoebox at `typed` (spec 10): makes sure the
 * extension may talk to that address, puts the helper on its connect page
 * and opens that page. Must run from a click, so Vivaldi can ask about a new
 * address. Returns a problem in plain English, or null.
 */
export async function startConnecting(typed: string): Promise<string | null> {
  const address = cleanAddress(typed);
  if (!address) return "That doesn't look like a web address. Check it and try again.";
  // Match patterns leave out the port: "http://localhost/*" covers localhost:3000.
  const { protocol, hostname } = new URL(address);
  const host = `${protocol}//${hostname}`;
  const origins = [`${host}/*`];
  const allowed =
    (await chrome.permissions.contains({ origins })) ||
    (await chrome.permissions.request({ origins }).catch(() => false));
  if (!allowed) return "The extension needs permission to talk to that address.";
  await chrome.storage.local.set({ connectAddress: address });
  await chrome.scripting.unregisterContentScripts({ ids: [HELPER_ID] }).catch(() => {});
  await chrome.scripting.registerContentScripts([
    {
      id: HELPER_ID,
      matches: [`${host}/extension/connect*`],
      js: ["connect-helper.js"],
      runAt: "document_idle",
    },
  ]);
  await chrome.tabs.create({ url: `${address}/extension/connect` });
  return null;
}
