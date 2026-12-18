"use server";

import { parseReaderDoc, type ReaderDoc } from "@shoebox/core/enrich/reader-doc";
import { storageFromEnv } from "@shoebox/core/storage";
import { createSupabase } from "@/lib/supabase/server";
import { testReaderDocs } from "./reader-test-docs";

export type ReaderResult =
  | { ok: true; doc: ReaderDoc; readAt: string }
  /** `pending`: the page hasn't been read yet (no page_content row). */
  | { ok: true; doc: null; pending: boolean }
  | { ok: false; error: string };

/**
 * The Reader tab's text for one bookmark (spec 6.1). The row is read as the
 * signed-in person, so Row Level Security decides what they may see; only
 * then is the file fetched from R2 (architecture pattern 8). The file is
 * checked against the Reader shape again before it is shown.
 */
export async function loadReader(bookmarkId: string): Promise<ReaderResult> {
  const supabase = await createSupabase();
  if (!supabase) {
    const doc = process.env.SHOEBOX_TEST_LIBRARY === "1" ? testReaderDocs[bookmarkId] : undefined;
    return doc
      ? { ok: true, doc, readAt: "2026-12-10T09:00:00Z" }
      : { ok: true, doc: null, pending: false };
  }

  const { data, error } = await supabase
    .from("page_content")
    .select("reader_key, extracted_at")
    .eq("bookmark_id", bookmarkId)
    .maybeSingle();
  if (error) return { ok: false, error: "Couldn't load the Reader text. Try again in a moment." };
  if (!data) return { ok: true, doc: null, pending: true };
  if (!data.reader_key) return { ok: true, doc: null, pending: false };

  const storage = storageFromEnv(process.env);
  if (!storage)
    return { ok: false, error: "File storage isn't set up on this copy of Shoebox yet." };
  const file = await storage.get(data.reader_key);
  if (!file) return { ok: true, doc: null, pending: false };
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(file.body));
  } catch {
    return { ok: true, doc: null, pending: false };
  }
  const doc = parseReaderDoc(json);
  return doc
    ? { ok: true, doc, readAt: data.extracted_at }
    : { ok: true, doc: null, pending: false };
}
