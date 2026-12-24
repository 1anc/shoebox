"use client";

import { useEffect, useSyncExternalStore } from "react";
import { offerCategories } from "@shoebox/core/organize";
import type { LibraryCategory } from "./types";

/**
 * The categories that fit each bookmark, kept in the browser once known. They
 * are asked for when something that can open the picker appears (the Details
 * tab, the save sheet), so they are there before the picker opens, and asked
 * again only for another title or after a while.
 */
const FRESH_MS = 10 * 60_000;
const fits = new Map<string, string[]>();
const asked = new Map<string, { title: string; at: number }>();
const listeners = new Set<() => void>();

async function ask(bookmarkId: string, title: string) {
  const last = asked.get(bookmarkId);
  if (last && last.title === title && Date.now() - last.at < FRESH_MS) return;
  const mine = { title, at: Date.now() };
  asked.set(bookmarkId, mine);
  const answer = await fetch(`/api/category-guesses/${encodeURIComponent(bookmarkId)}`)
    .then((r) => (r.ok ? (r.json() as Promise<{ categories: string[] }>) : null))
    .catch(() => null);
  // A newer question's answer counts, not this one.
  if (asked.get(bookmarkId) !== mine) return;
  if (!answer) {
    asked.delete(bookmarkId); // So opening the picker asks again.
    return;
  }
  fits.set(bookmarkId, answer.categories);
  listeners.forEach((tell) => tell());
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

/**
 * The categories to offer for a bookmark (spec 2.1). Until they are known it
 * offers nothing, rather than chips that would be wrong; the picker keeps the
 * chips it shows in place and adds later ones after them.
 */
export function useCategoryGuesses(
  /** Null before a "+ New" box is saved: nothing to guess from yet. */
  bookmarkId: string | null,
  /** Null while its details are still coming: then only an open picker asks. */
  title: string | null,
  categories: LibraryCategory[],
  open: boolean,
): string[] {
  const known = useSyncExternalStore(
    subscribe,
    () => (bookmarkId ? fits.get(bookmarkId) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (bookmarkId && (title !== null || open)) void ask(bookmarkId, title ?? "");
  }, [bookmarkId, title, open]);
  const byUse = () => [...categories].sort((x, y) => y.count - x.count).map((c) => c.id);
  // Before Save there is no page to guess from: a small library still shows all.
  if (!bookmarkId) return offerCategories([], byUse());
  if (!known) return [];
  return offerCategories(
    known,
    [...categories].sort((x, y) => y.count - x.count).map((c) => c.id),
  );
}
