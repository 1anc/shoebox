import type { BookmarkType } from "@shoebox/ui/shoebox/type-icon";

/** A category as shown on a bookmark. */
export type CategoryRef = { id?: string; name: string; icon?: string };

/** A category of the library (spec 4.1), with how many bookmarks it holds. */
export type LibraryCategory = {
  id: string;
  name: string;
  parent_id: string | null;
  /** A Lucide icon name ("croissant"); empty for the default folder. */
  icon: string;
  pinned: boolean;
  /** Bookmarks in it and its subcategories, each counted once. */
  count: number;
};

/**
 * What the library screens need to show a bookmark. This mirrors the
 * `bookmarks` table in docs/architecture.md; the real data replaces the
 * sample once saving works (#5, #6).
 */
export type LibraryBookmark = {
  id: string;
  title: string;
  url: string;
  site: string;
  type: BookmarkType;
  savedAt: string;
  /** Where the first save came from (bookmarks.saved_via), for the Save history. */
  savedVia?: "android" | "extension" | "web" | "import";
  categories: CategoryRef[];
  /** Live tags, A to Z. `ai`: added by AI (spec 4.3). */
  tags: TagRef[];
  note?: string;
  /** The page's own summary (bookmarks.description; Raindrop's excerpt for imports). */
  description?: string;
  /**
   * While searching: where the words matched when not in the title, and a
   * snippet with the matched words between U+E000 and U+E001 (spec 5.1).
   */
  match?: { field: "note" | "description" | "link"; snippet: string };
  favorite?: boolean;
  /** Archived: out of the main list, still in Archive and search (spec 4.5). */
  archived?: boolean;
  /** Details are still being fetched in the background (spec 1: the "processing" dot). */
  processing?: boolean;
  /** The quick retries failed (spec 2.3): shows "Needs details" and a Retry now button. */
  needsDetails?: boolean;
  /** Whether the site allows being shown inside the app (sites.can_frame). */
  canFrame: boolean;
};

/** How many bookmarks each place in the sidebar holds (spec 1b). */
export type PlaceCounts = {
  library: number;
  inbox: number;
  favorites: number;
  archive: number;
  trash: number;
};

/** One row on the Trash screen (spec 4.5): a deleted bookmark or category. */
export type TrashItem = { id: string; title: string; deletedAt: string } & (
  | { kind: "bookmark"; type: BookmarkType; site: string }
  | {
      kind: "category";
      /** A Lucide icon name; empty for the default folder. */
      icon: string;
      /** How many subcategories went to Trash with it. */
      subcategories: number;
    }
);

/** A tag as shown on a bookmark. */
export type TagRef = { id: string; name: string; ai?: boolean };

/** A tag of the library (spec 4.3), with how many live bookmarks have it. */
export type LibraryTag = { id: string; name: string; aliases: string[]; count: number };
