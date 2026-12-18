/**
 * The capture module's rules: what a save becomes (spec 1b "+ New" and 2.1).
 * The writing itself happens in the app, as the signed-in person.
 */
import { cleanLink, findFirstLink, normalizeLink, parseLink, siteName } from "./url";

export type NewItem = {
  url: string;
  original_url: string;
  normalized_url: string;
  title: string;
  note: string;
  type: "note" | "reddit" | "video" | "other";
  site_name: string;
  /** Links wait for their details (spec 2.3); a note has none to fetch. */
  processing_state: "pending" | "done";
};

/** The longest title made from a note's first line. */
const TITLE_MAX = 120;

/** A first guess at the type from the link alone. The background job refines it. */
function typeFromLink(url: URL): NewItem["type"] {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "reddit.com" || host.endsWith(".reddit.com") || host === "redd.it") return "reddit";
  if (host === "youtu.be" || host.endsWith("youtube.com") || host === "vimeo.com") return "video";
  return "other";
}

/**
 * NAV-1: a link becomes a bookmark, text becomes a text note, and a link
 * with text becomes a bookmark whose note is the text. Several links: the
 * first is saved and the rest stay in the note (spec 2.1). Null when empty.
 */
export function newItemFromText(input: string): NewItem | null {
  const text = input.trim();
  if (!text) return null;

  const found = findFirstLink(text);
  if (found) {
    const rest = `${text.slice(0, found.start)} ${text.slice(found.end)}`.replace(/[ \t]+/g, " ");
    const url = parseLink(found.link)!;
    const cleaned = cleanLink(found.link);
    return {
      url: cleaned,
      original_url: url.toString(),
      normalized_url: normalizeLink(cleaned),
      // The background job fills in the real title; until then the list shows the site.
      title: "",
      note: rest
        .split("\n")
        .map((line) => line.trim())
        .join("\n")
        .trim(),
      type: typeFromLink(url),
      site_name: siteName(cleaned),
      processing_state: "pending",
    };
  }

  const firstLine = (text.split("\n")[0] ?? "").trim();
  return {
    url: "",
    original_url: "",
    normalized_url: "",
    title: firstLine.length > TITLE_MAX ? `${firstLine.slice(0, TITLE_MAX - 1)}…` : firstLine,
    note: text,
    type: "note",
    site_name: "",
    processing_state: "done",
  };
}

/**
 * A page saved from the Vivaldi extension (spec 2.2): the tab's link and the
 * title the browser shows for it. The background job fills in the rest and
 * keeps this title. Null when the tab isn't a web page (such as a settings page).
 */
export function newItemFromPage(link: string, title: string): NewItem | null {
  const url = parseLink(link);
  if (!url || !/^https?:\/\//i.test(link.trim())) return null;
  const cleaned = cleanLink(url.toString());
  const name = title.replace(/\s+/g, " ").trim();
  return {
    url: cleaned,
    original_url: url.toString(),
    normalized_url: normalizeLink(cleaned),
    // Browsers show the address as the title of a page that has none.
    title: name === link.trim() || name === url.toString() ? "" : name.slice(0, TITLE_MAX * 2),
    note: "",
    type: typeFromLink(url),
    site_name: siteName(cleaned),
    processing_state: "pending",
  };
}

/**
 * Saving an already-saved link again (spec 2.1): new note text is added below
 * the old note, never replacing it. Null when there is nothing new to add.
 */
export function mergeNote(existing: string, added: string): string | null {
  const add = added.trim();
  const old = existing.trim();
  if (!add || old.split(/\n\s*\n/).some((part) => part.trim() === add)) return null;
  return old ? `${old}\n\n${add}` : add;
}

/**
 * What a share from another Android app becomes (spec 2.1). `text` is what
 * the app shared and `subject` the title it sent with it, if any. Same rules
 * as "+ New", plus SAVE-11: apps such as YouTube and X share "title + link",
 * so text around the link that matches the shared title becomes the title
 * and the note stays empty. A subject with a bare link is the title too.
 */
export function newItemFromShare(text: string, subject = ""): NewItem | null {
  const item = newItemFromText(text);
  if (!item || item.type === "note") return item;
  const title = subject.replace(/\s+/g, " ").trim();
  const rest = item.note.replace(/\s+/g, " ").trim();
  const sameText = (a: string, b: string) =>
    a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;
  if (rest && title && sameText(rest, title)) {
    return { ...item, title: title.slice(0, TITLE_MAX * 2), note: "" };
  }
  if (!rest && title && title !== item.url && title !== item.original_url) {
    return { ...item, title: title.slice(0, TITLE_MAX * 2) };
  }
  return item;
}
