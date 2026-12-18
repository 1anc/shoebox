/**
 * The import module's Raindrop rules (spec 8.0 and 8.1): reading Raindrop's
 * CSV export (or its HTML export as a fallback) and planning what each row
 * becomes. Nothing here writes; the dry run and the real import both start
 * from `planImport`, so their counts always match (IMP-4).
 */
import { newItemFromPage } from "../capture";
import { MAX_DEPTH } from "../organize";
import { readCsv } from "./csv";

/** One bookmark as Raindrop exported it, before any of Shoebox's rules. */
export type RaindropRow = {
  /** 1 for the first bookmark in the file. */
  row: number;
  /** Raindrop's own id. The HTML export has none. */
  raindropId: string | null;
  title: string;
  note: string;
  excerpt: string;
  url: string;
  /** The collection path, top level first. Empty for Unsorted. */
  folder: string[];
  tags: string[];
  /** When it was saved, as an ISO time, or the text as found when unreadable. */
  created: string;
  cover: string;
  highlights: { text: string; color: string | null }[];
  favorite: boolean;
};

export type ParseResult =
  | { ok: true; source: "raindrop_csv" | "raindrop_html"; rows: RaindropRow[] }
  | { ok: false; error: string };

const CSV_COLUMNS = ["id", "title", "note", "excerpt", "url", "folder", "tags", "created"];

/** Reads a Raindrop export, CSV or HTML, picked from its content. */
export function readRaindropExport(text: string): ParseResult {
  const start = text.trimStart().slice(0, 200).toLowerCase();
  if (start.startsWith("<!doctype netscape-bookmark-file")) {
    return { ok: true, source: "raindrop_html", rows: readRaindropHtml(text) };
  }
  const records = readCsv(text);
  const header = (records[0] ?? []).map((h) => h.trim().toLowerCase());
  if (!CSV_COLUMNS.every((c) => header.includes(c))) {
    return {
      ok: false,
      error:
        "This doesn't look like a Raindrop export. In Raindrop, choose Settings › Backups › Export as CSV (or HTML), then pick that file here.",
    };
  }
  const col = (record: string[], name: string) => record[header.indexOf(name)] ?? "";
  const rows = records.slice(1).map((r, i): RaindropRow => ({
    row: i + 1,
    raindropId: col(r, "id").trim() || null,
    title: col(r, "title"),
    note: col(r, "note"),
    excerpt: col(r, "excerpt"),
    url: col(r, "url").trim(),
    folder: splitFolder(col(r, "folder")),
    tags: splitTags(col(r, "tags"), ", "),
    created: col(r, "created").trim(),
    cover: col(r, "cover").trim(),
    highlights: splitHighlights(col(r, "highlights")),
    favorite: col(r, "favorite").trim().toLowerCase() === "true",
  }));
  return { ok: true, source: "raindrop_csv", rows };
}

/**
 * Raindrop joins the path with " / " (space, slash, space). A slash without
 * spaces is part of a name ("Notes/PKM alt"). "Unsorted" means no collection.
 */
export function splitFolder(folder: string): string[] {
  const parts = folder
    .split(" / ")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length === 1 && parts[0] === "Unsorted" ? [] : parts;
}

function splitTags(tags: string, separator: string): string[] {
  return tags
    .split(separator.trim())
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Several highlights in one CSV cell are joined by a blank line and "Highlight:". */
function splitHighlights(cell: string): RaindropRow["highlights"] {
  if (!cell.trim()) return [];
  return cell
    .replace(/^Highlight:/, "")
    .split("\n\nHighlight:")
    .map((text) => ({ text: text.trim(), color: null }))
    .filter((h) => h.text);
}

// HTML (Netscape bookmark file) ----------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function attr(tag: string, name: string): string {
  const match = new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag);
  return match ? decode(match[1] ?? "") : "";
}

/**
 * Reads Raindrop's HTML export: folders are <H3> headings with a <DL> list
 * under them, bookmarks are <A> links, and a <DD> after a link holds its
 * note or one highlight (<blockquote>).
 */
export function readRaindropHtml(html: string): RaindropRow[] {
  const rows: RaindropRow[] = [];
  const path: string[] = [];
  let pendingFolder: string | null = null;
  let last: RaindropRow | null = null;
  const token =
    /<DT><H3[^>]*>([\s\S]*?)<\/H3>|<DL>|<\/DL>|<DT>(<A[^>]*>)([\s\S]*?)<\/A>|<DD>([\s\S]*?)(?=<DT>|<DD>|<\/DL>)/gi;
  for (let m = token.exec(html); m; m = token.exec(html)) {
    const [whole, folder, linkTag, linkText, dd] = m;
    if (folder !== undefined) {
      pendingFolder = decode(folder).trim();
    } else if (/^<DL>/i.test(whole)) {
      // The <DL> after the very first heading is the file's own outer list.
      if (pendingFolder !== null) path.push(pendingFolder);
      else path.push("");
      pendingFolder = null;
    } else if (/^<\/DL>/i.test(whole)) {
      path.pop();
      last = null;
    } else if (linkTag !== undefined) {
      const seconds = Number(attr(linkTag, "ADD_DATE"));
      const folderPath = path.filter(Boolean);
      last = {
        row: rows.length + 1,
        raindropId: null,
        title: decode(linkText ?? ""),
        note: "",
        excerpt: "",
        url: attr(linkTag, "HREF").trim(),
        folder: folderPath.length === 1 && folderPath[0] === "Unsorted" ? [] : folderPath,
        tags: splitTags(attr(linkTag, "TAGS"), ","),
        created:
          Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : "",
        cover: attr(linkTag, "DATA-COVER"),
        highlights: [],
        favorite: attr(linkTag, "DATA-IMPORTANT") === "true",
      };
      rows.push(last);
    } else if (dd !== undefined && last) {
      const quote = /^\s*<blockquote([^>]*)>([\s\S]*?)<\/blockquote>/i.exec(dd);
      if (quote) {
        const color = attr(quote[1] ?? "", "COLOR");
        last.highlights.push({
          text: decode(quote[2] ?? "").trim(),
          color: color && color !== "undefined" ? color : null,
        });
      } else {
        last.note = decode(dd).trim();
      }
    }
  }
  return rows;
}

// Planning ---------------------------------------------------------------------

/**
 * Tags that only automations added: `IFTTT`, and the `reddit <name>` tag IFTTT
 * puts next to it. The owner decided (2026-12-14) to replace them with one.
 */
const AUTOMATION_TAG_IFTTT = "ifttt";
const AUTOMATION_TAG_REDDIT = /^reddit \S+$/i;
export const AUTOMATION_TAG = "via IFTTT";
/** Date tags such as "October 17 2023" are dropped (the owner, 2026-12-14). */
const DATE_TAG =
  /^(january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2},? \d{4}$/i;

const NAME_MAX = 100;

/** The tags kept for a bookmark (spec 8.1, decisions in tests/fixtures/raindrop/README.md). */
export function keptTags(tags: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (tag: string) => {
    if (!seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      out.push(tag);
    }
  };
  const byIfttt = tags.some((tag) => tag.toLowerCase() === AUTOMATION_TAG_IFTTT);
  for (const tag of tags) {
    if (tag.toLowerCase() === AUTOMATION_TAG_IFTTT || (byIfttt && AUTOMATION_TAG_REDDIT.test(tag)))
      add(AUTOMATION_TAG);
    else if (!DATE_TAG.test(tag)) add(tag);
  }
  return out;
}

export type Problem = { row: number; message: string };

/** What one row becomes. Exactly one outcome per row (spec 8.0 rule 4). */
export type PlannedItem = {
  row: number;
  raindrop_id: string | null;
  /** "import": a new bookmark, unless the library already has it. "skip": left out, with a reason. */
  action: "import" | "skip";
  reason: string | null;
  /** The row number earlier in the file with the same link, if any; this row merges into it. */
  same_link_as: number | null;
  url: string;
  original_url: string;
  normalized_url: string;
  title: string;
  description: string;
  note: string;
  type: "other" | "reddit" | "video" | "note";
  site_name: string;
  /** Null when the file's date couldn't be read: the import time is used. */
  saved_at: string | null;
  /** Category path, top level first; empty means the Inbox. */
  category: string[];
  tags: string[];
  favorite: boolean;
  highlights: RaindropRow["highlights"];
};

export type ImportPlan = {
  items: PlannedItem[];
  /** Every category path the import needs, parents before children, as "A / B". */
  categories: string[][];
  problems: Problem[];
  counts: {
    rows: number;
    /** Rows that would become bookmarks (before checking the library). */
    toImport: number;
    /** Rows whose link appears earlier in the file: merged into that bookmark. */
    sameLinkInFile: number;
    skipped: number;
    inbox: number;
    categories: number;
  };
};

/** Bookmarks per category path ("A / B"), as in the file. For the count check (spec 8.0 rule 5). */
export function countsPerCategory(plan: ImportPlan): Map<string, number> {
  // A link saved twice in the same collection becomes one bookmark there.
  const links = new Map<string, Set<string>>();
  for (const item of plan.items) {
    if (item.action !== "import" || !item.category.length) continue;
    const key = item.category.join(" / ");
    const set = links.get(key) ?? new Set<string>();
    set.add(item.normalized_url);
    links.set(key, set);
  }
  return new Map([...links].map(([key, set]) => [key, set.size]));
}

/**
 * A tab put to sleep by a "suspender" browser extension was saved as the
 * extension's own page, with the real link inside it after "uri=".
 */
export function unwrapSuspended(url: string): string {
  if (!/^chrome-extension:\/\//i.test(url)) return url;
  const match = /[#&?]uri=(.+)$/.exec(url);
  return match?.[1] ?? url;
}

/**
 * Applies Shoebox's rules to every row: cleaned links, categories from
 * collections (Unsorted goes to the Inbox), kept tags, readable dates, and
 * one outcome per row with a reason for every skip.
 */
export function planImport(rows: RaindropRow[]): ImportPlan {
  const problems: Problem[] = [];
  const items: PlannedItem[] = [];
  const seenIds = new Map<string, number>();
  const seenLinks = new Map<string, number>();
  const paths = new Map<string, string[]>();

  for (const r of rows) {
    const page = newItemFromPage(unwrapSuspended(r.url), r.title);
    let reason: string | null = null;
    if (!r.url) reason = "No link";
    else if (!page) reason = `Not a web link: ${r.url.slice(0, 200)}`;
    else if (r.raindropId && seenIds.has(r.raindropId))
      reason = `Same Raindrop bookmark as row ${seenIds.get(r.raindropId)}`;
    if (r.raindropId && !seenIds.has(r.raindropId)) seenIds.set(r.raindropId, r.row);

    const time = Date.parse(r.created);
    const savedAt = Number.isFinite(time) ? new Date(time).toISOString() : null;
    if (!reason && savedAt === null) {
      problems.push({
        row: r.row,
        message: `Unreadable date "${r.created}": saved with the import time`,
      });
    }

    let category = r.folder.map((name) => {
      if (name.length <= NAME_MAX) return name;
      problems.push({ row: r.row, message: `Category name shortened to ${NAME_MAX} characters` });
      return name.slice(0, NAME_MAX);
    });
    if (category.length > MAX_DEPTH) {
      problems.push({
        row: r.row,
        message: `"${r.folder.join(" / ")}" is deeper than ${MAX_DEPTH} levels: the last levels are joined into one name`,
      });
      category = [
        ...category.slice(0, MAX_DEPTH - 1),
        category
          .slice(MAX_DEPTH - 1)
          .join(" / ")
          .slice(0, NAME_MAX),
      ];
    }

    let sameLinkAs: number | null = null;
    if (!reason && page) {
      sameLinkAs = seenLinks.get(page.normalized_url) ?? null;
      if (sameLinkAs === null) seenLinks.set(page.normalized_url, r.row);
      // Shoebox names are unique ignoring capitals (spec 4.1), so collections
      // that differ only in capitals become one, spelled as first seen.
      for (let depth = 1; depth <= category.length; depth++) {
        const path = category.slice(0, depth);
        const key = path.join(" / ").toLowerCase();
        const known = paths.get(key);
        if (!known) paths.set(key, path);
        else if (known.join(" / ") !== path.join(" / ")) {
          const message = `"${path.join(" / ")}" and "${known.join(" / ")}" differ only in capitals: they become one category, "${known.join(" / ")}"`;
          if (!problems.some((x) => x.message === message)) problems.push({ row: r.row, message });
        }
      }
      category = paths.get(category.join(" / ").toLowerCase()) ?? category;
    }
    if (reason) problems.push({ row: r.row, message: `Skipped: ${reason}` });

    items.push({
      row: r.row,
      raindrop_id: r.raindropId,
      action: reason ? "skip" : "import",
      reason,
      same_link_as: sameLinkAs,
      url: page?.url ?? r.url,
      original_url: page?.original_url ?? r.url,
      normalized_url: page?.normalized_url ?? "",
      title: r.title.trim(),
      description: r.excerpt.trim(),
      note: r.note.trim(),
      type: page?.type ?? "other",
      site_name: page?.site_name ?? "",
      saved_at: savedAt,
      category,
      tags: keptTags(r.tags),
      favorite: r.favorite,
      highlights: r.highlights,
    });
  }

  const imported = items.filter((i) => i.action === "import");
  const categories = [...paths.values()].sort((a, b) => a.length - b.length);
  return {
    items,
    categories,
    problems,
    counts: {
      rows: rows.length,
      toImport: imported.filter((i) => i.same_link_as === null).length,
      sameLinkInFile: imported.filter((i) => i.same_link_as !== null).length,
      skipped: items.length - imported.length,
      inbox: imported.filter((i) => !i.category.length && i.same_link_as === null).length,
      categories: categories.length,
    },
  };
}
