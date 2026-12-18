import { normalizeLink, parseLink } from "@shoebox/core/url";

/**
 * Whether a tab can be saved: only web pages, not browser pages such as
 * vivaldi://settings or the extension's own pages.
 */
export function isWebPage(url: string | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url) && parseLink(url) !== null;
}

/**
 * The links already in the library, in their duplicate-spotting form, for
 * the toolbar mark (spec 2.2, EXT-2). Kept inside the extension and checked
 * here, so the pages the owner visits are never sent anywhere.
 */
export class SavedLinks {
  private links: Set<string>;

  constructor(links: Iterable<string> = []) {
    this.links = new Set(links);
  }

  has(url: string | undefined): boolean {
    return isWebPage(url) && this.links.has(normalizeLink(url));
  }

  add(normalizedUrl: string) {
    if (normalizedUrl) this.links.add(normalizedUrl);
  }

  remove(normalizedUrl: string) {
    this.links.delete(normalizedUrl);
  }

  toArray(): string[] {
    return [...this.links];
  }
}
