import type { PageParams } from "./library-page";

/**
 * The Library's address with one switch filter on, keeping the rest of the
 * old address (search words, other filters, the sort): "/favorites?q=x"
 * becomes "/?q=x&favorite=1".
 */
export function filteredLibrary(params: PageParams, filter: "favorite" | "archived"): string {
  const p = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === filter || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) p.append(key, v);
  }
  p.set(filter, "1");
  return `/?${p.toString()}`;
}
