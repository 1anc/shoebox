import { normalizeLink } from "@shoebox/core/url";
import { isWebPage } from "./saved-links";

/**
 * Auto-fill for "needs details" bookmarks (spec 2.2, 2.3, DET-1). Reading a
 * page needs access to every site, so the switch is that access itself: it is
 * on exactly while the owner has allowed all sites, and turning it off takes
 * the access away again.
 */
export const ALL_SITES: chrome.permissions.Permissions = {
  origins: ["https://*/*", "http://*/*"],
};

/** The most of a page that is sent: the server keeps no more than this. */
export const MAX_PAGE_CHARS = 2_000_000;

/** What the tip next to the switch says. */
export const AUTOFILL_TIP =
  'When you open a page that Shoebox couldn\'t read ("needs details"), the extension reads its title and summary from your tab and fills them in. Only those pages are sent. Vivaldi asks once for access to all sites.';

/**
 * The bookmarks marked "needs details", in their duplicate-spotting form.
 * Checked here, so only a page that is already in the library and needs
 * details is ever sent, and each one at most once while the browser runs.
 */
export class NeedsDetails {
  private links: Set<string>;
  private tried = new Set<string>();

  constructor(links: Iterable<string> = []) {
    this.links = new Set(links);
  }

  /**
   * The key to send the page under, or null when this page isn't one of them.
   * Give the address the tab started from too: a link that redirects (a
   * Reddit share link, say) is saved under that one, not where it ends up.
   */
  wanted(...urls: (string | undefined)[]): string | null {
    for (const url of urls) {
      if (!isWebPage(url)) continue;
      const key = normalizeLink(url);
      if (this.links.has(key) && !this.tried.has(key)) return key;
    }
    return null;
  }

  /** Sent (or failed): don't send it again until the list is fetched again. */
  tryOnce(key: string) {
    this.tried.add(key);
  }

  done(key: string) {
    this.links.delete(key);
  }

  toArray(): string[] {
    return [...this.links];
  }
}

/** Runs inside the tab: the page as the browser shows it. */
export function readOpenPage(maxChars: number): { url: string; html: string; contentType: string } {
  return {
    url: location.href,
    html: document.documentElement.outerHTML.slice(0, maxChars),
    contentType: document.contentType,
  };
}
