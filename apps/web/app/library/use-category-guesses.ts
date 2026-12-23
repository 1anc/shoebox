"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { guessCategories, type CategoryHabits } from "@shoebox/core/organize";
import { loadCategoryHabits } from "./category-actions";
import type { LibraryCategory } from "./types";

/**
 * The owner's category habits, kept in the browser once loaded, so the picker
 * opens with its guesses already there. Fetched again when something that can
 * open the picker appears and the copy is over a minute old.
 */
const FRESH_MS = 60_000;
let habits: CategoryHabits | null = null;
let asked = 0;
const listeners = new Set<() => void>();

function refresh() {
  if (Date.now() - asked < FRESH_MS) return;
  asked = Date.now();
  loadCategoryHabits()
    .catch(() => null)
    .then((next) => {
      if (!next) return;
      habits = next;
      listeners.forEach((tell) => tell());
    });
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

/**
 * The categories to offer for a link (spec 2.1). What the picker opened with
 * stays while it is open, so no chip moves under the owner's finger.
 */
export function useCategoryGuesses(
  link: string,
  categories: LibraryCategory[],
  open: boolean,
): string[] {
  const known = useSyncExternalStore(
    subscribe,
    () => habits,
    () => null,
  );
  useEffect(refresh, [link]);
  const biggest = [...categories].sort((x, y) => y.count - x.count).map((c) => c.id);
  const now = guessCategories(link, known, biggest);
  const [held, setHeld] = useState<string[] | null>(null);
  if (open && !held) setHeld(now);
  if (!open && held) setHeld(null);
  return held ?? now;
}
