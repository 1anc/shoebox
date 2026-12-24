"use client";

import { GUESSES, offerCategories } from "@shoebox/core/organize";
import {
  followGuesses,
  guessOnDevice,
  joinGuesses,
  MAX_FITS,
  readHabits,
  type GuessState,
  type GuessTry,
} from "@shoebox/core/organize/guesses";
import { useEffect, useRef, useState } from "react";

/** The device's own copy of the categories (the phone, the Vivaldi extension). */
type CategoryCopy = {
  categories: { id: string }[];
  /** The biggest categories, first the biggest. */
  suggested: string[];
  habits?: unknown;
};

/**
 * The category picker's suggestions on the phone's save sheet and in the
 * Vivaldi popup (spec 2.1 and 2.2, Issue #137): at once what the device can
 * guess by itself, then what Shoebox knows once the save has arrived. `hint`
 * is the grey line for while there is nothing to show. Saving never waits
 * for any of this.
 */
export function useDeviceGuesses({
  page,
  copy,
  ask,
  offline = false,
}: {
  /** What is being saved, or null while that isn't known yet. */
  page: { url: string; title: string } | null;
  copy: CategoryCopy | null;
  /** One try at Shoebox's answer; null when it can't be asked at all (not connected). */
  ask: (() => Promise<GuessTry>) | null;
  offline?: boolean;
}): { suggested: string[]; hint?: string; steady: boolean; most?: number } {
  // Guessed once, then kept: a fresh copy arriving must not change the chips.
  const [first, setFirst] = useState<string[] | null>(null);
  if (!first && page && copy) setFirst(guessOnDevice(page, readHabits(copy.habits)));
  const [fits, setFits] = useState<string[]>([]);
  const [state, setState] = useState<GuessState>("looking");

  const latestAsk = useRef(ask);
  useEffect(() => {
    latestAsk.current = ask;
  });
  const asking = !!page && !!ask;
  useEffect(() => {
    if (!asking) return;
    return followGuesses(
      async () => (await latestAsk.current?.()) ?? "failed",
      (next, categories) => {
        setState(next);
        if (categories) setFits((shown) => joinGuesses(shown, categories));
      },
    );
  }, [asking]);

  if (!copy) return { suggested: [], steady: false };
  const ids = [...new Set([...copy.suggested, ...copy.categories.map((c) => c.id)])];
  const live = new Set(copy.categories.map((c) => c.id));
  const known = ids.filter((id) => live.has(id));
  const fitting = joinGuesses(first ?? [], fits);
  // A small library shows whole, so nothing is on its way.
  if (known.length <= GUESSES) {
    return { suggested: offerCategories(fitting, known), steady: false };
  }
  const hint =
    state === "done"
      ? `No category fits this ${page && !page.url ? "note" : "page"}`
      : offline
        ? "No suggestions while offline"
        : ask && state === "looking"
          ? "Looking for suggestions…"
          : "No suggestions right now";
  return {
    suggested: fitting.filter((id) => live.has(id)),
    hint,
    steady: true,
    most: MAX_FITS,
  };
}
