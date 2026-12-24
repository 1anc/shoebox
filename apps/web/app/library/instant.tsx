"use client";

import { useCallback, useOptimistic, useTransition } from "react";
import { whileSaving } from "./saving";
import type { TrashChange } from "./trash-changes";
import { useTrash } from "./trash-now";
import { useUndo, type Change } from "./undo";

/** What every server action that changes something answers. */
export type Result = { ok: true } | { ok: false; error: string };

/** Shown when the server can't be reached at all. */
export const unreachable = "Shoebox couldn't reach the server, so nothing was changed. Try again.";

/**
 * One action the owner took (architecture pattern 14): what the screen shows
 * at once, the server work behind it, and the notice for it.
 */
export type Instant<C> = {
  /** Applied to the screen at once, before the server answers. */
  change: C;
  /** The server action. Its own `revalidatePath` brings the real data. */
  run: () => Promise<Result>;
  /** The notice shown at once, such as "Archived". */
  text?: string;
  /** How Undo puts it back. Undo is instant too. */
  undo?: { change: C; run: () => Promise<Result>; trash?: TrashChange };
  /** What it does to Trash, for anything that moves there, comes back or is deleted. */
  trash?: TrashChange;
};

/**
 * Makes every action feel instant (architecture pattern 14, spec 1).
 *
 * `serverState` is what the server last sent; `apply` works out what the
 * screen shows with one change on top. Returns what to show, and `act` to
 * take an action: the screen changes at once, the server confirms in the
 * background, and if it fails the screen goes back by itself (React's
 * useOptimistic drops the change) and the Undo notice says what went wrong
 * in plain English.
 */
export function useInstant<T, C>(serverState: T, apply: (state: T, change: C) => T) {
  const [shown, show] = useOptimistic(serverState, apply);
  const [, start] = useTransition();
  const say = useUndo();
  const { show: showTrash } = useTrash();

  // Applies `change` at once and runs `run`. The change stays on screen until
  // the server's answer, with its new data, has arrived.
  const go = useCallback(
    (change: C, run: () => Promise<Result>, trash?: TrashChange) =>
      new Promise<Result>((resolve) => {
        start(async () => {
          show(change);
          if (trash) showTrash(trash);
          // Until the server answers, closing the page asks first.
          const done = await whileSaving(run).catch((): Result => ({
            ok: false,
            error: unreachable,
          }));
          resolve(done);
        });
      }),
    [show, showTrash],
  );

  const act = useCallback(
    (action: Instant<C>) => {
      const { undo } = action;
      const notice: Change | null = action.text
        ? {
            text: action.text,
            // The notice reports a failed Undo itself.
            back: undo ? () => go(undo.change, undo.run, undo.trash) : undefined,
          }
        : null;
      if (notice) say(notice);
      void go(action.change, action.run, action.trash).then((done) => {
        if (!done.ok) say({ text: done.error });
      });
    },
    [go, say],
  );

  return [shown, act] as const;
}
