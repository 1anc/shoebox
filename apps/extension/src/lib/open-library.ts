import { chromeSessionStore, DEFAULT_ADDRESS } from "./session";

/** Where the library is: the start page of the connected Shoebox. */
export function libraryAddress(address: string | null | undefined): string {
  return `${address ?? DEFAULT_ADDRESS}/`;
}

/**
 * Opens the owner's library from the extension: switches to a Shoebox tab that's
 * already open, or opens a new one (spec 2.2).
 */
export async function openLibrary(): Promise<void> {
  const address = (await chromeSessionStore.get())?.address ?? DEFAULT_ADDRESS;
  // Compared by origin, because match patterns can't name a port (self-hosted copies may use one).
  const tabs = await chrome.tabs.query({});
  const open = tabs.find((tab) => originOf(tab.url) === originOf(address));
  if (open?.id !== undefined) {
    await chrome.tabs.update(open.id, { active: true });
    if (open.windowId !== undefined) await chrome.windows.update(open.windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url: libraryAddress(address) });
}

function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}
