/**
 * The read_page job (spec 6.1, Reader tab): fetches the whole page, finds
 * the article and stores it in R2 as a Reader document plus plain text
 * (architecture pattern 8). The page_content row says where the files are.
 * A page with no article still gets a row, with no reader_key, so the
 * Reader tab can say "no Reader text" instead of waiting forever.
 * Runs through the owner-scoped helper, never as an admin query.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import type { Row } from "@shoebox/db";
import { storageFromEnv, storageKey, type FileStore } from "../storage";
import { fetchPage } from "./fetch-page";
import { readerFromHtml } from "./reader-from-html";

type OwnerDb = ReturnType<typeof asOwner>;

/** Pages whose Reader comes from somewhere else, so this job skips them. */
export function wantsReaderText(url: string, contentType: string): boolean {
  if (!contentType.includes("html")) return false;
  // Reddit posts get their own Reader (the post and its comments, spec 3).
  const host = new URL(url).hostname.replace(/^www\./, "");
  return !/(^|\.)reddit\.com$|(^|\.)redd\.it$/.test(host);
}

export async function readPageJob(
  db: OwnerDb,
  bookmarkId: string,
  storage: FileStore | null = storageFromEnv(process.env),
): Promise<void> {
  if (!storage) throw new Error("File storage (R2) isn't set up, so Reader text can't be kept");
  const { data, error } = await db
    .select("bookmarks", "id, url")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (error) throw new Error(`Couldn't read the bookmark: ${error.message}`);
  const bookmark = data as Pick<Row<"bookmarks">, "id" | "url"> | null;
  // Deleted meanwhile, or a text note: nothing to read.
  if (!bookmark?.url) return;

  const page = await fetchPage(bookmark.url, { whole: true });
  if (page.status >= 400) throw new Error(`The site answered ${page.status}`);
  const read = wantsReaderText(page.finalUrl, page.contentType)
    ? readerFromHtml(page.html, page.finalUrl)
    : null;

  let row: Partial<Row<"page_content">> = {
    reader_key: null,
    text_key: null,
    snippet: "",
    word_count: 0,
    language: null,
  };
  if (read) {
    const readerKey = storageKey(db.ownerId, "reader", bookmarkId, "reader.json");
    const textKey = storageKey(db.ownerId, "reader", bookmarkId, "text.txt");
    const utf8 = new TextEncoder();
    await storage.put(readerKey, utf8.encode(JSON.stringify(read.doc)), "application/json");
    await storage.put(textKey, utf8.encode(read.text), "text/plain; charset=utf-8");
    row = {
      reader_key: readerKey,
      text_key: textKey,
      snippet: read.snippet,
      word_count: read.doc.wordCount,
      language: read.language,
    };
  }
  const stored = { ...row, extracted_at: new Date().toISOString() };

  // One row per bookmark: reading the page again replaces it.
  const existing = await db
    .select("page_content", "id")
    .eq("bookmark_id", bookmarkId)
    .maybeSingle();
  if (existing.error) throw new Error(`Couldn't read page content: ${existing.error.message}`);
  const saved = existing.data
    ? await db.update("page_content", stored).eq("bookmark_id", bookmarkId)
    : await db.insert("page_content", { ...stored, bookmark_id: bookmarkId });
  if (saved.error) throw new Error(`Couldn't store page content: ${saved.error.message}`);
}
