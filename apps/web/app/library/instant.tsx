"use client";

import { useCallback, useOptimistic, useTransition } from "react";
import { useUndo, type Change } from "./undo";

/** What every server action that changes something answers. */
export type Result = { ok: true } | { ok: false; error: string };

/** Shown when the server can't be reached at all. */
export const unreachable = "Shoebox couldn't reach the server, so nothing was changed. Try again.";

/**
 * How many changes are still on their way to the server. While any are, the
 * browser asks "Leave page?" before the page closes or reloads, so a change
 * shown on screen is never lost (the owner, 2026-12-19).
 */
let onTheirWay = 0;

function askBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  // Older browsers need this as well to show the question.
  event.returnValue = "";
}

function saving(more: 1 | -1) {
  onTheirWay += more;
  if (more === 1 && onTheirWay === 1) window.addEventListener("beforeunload", askBeforeLeaving);
  if (onTheirWay === 0) window.removeEventListener("beforeunload", askBeforeLeaving);
}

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
  undo?: { change: C; run: () => Promise<Result> };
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

  // Applies `change` at once and runs `run`. The change stays on screen until
  // the server's answer, with its new data, has arrived.
  const go = useCallback(
    (change: C, run: () => Promise<Result>) =>
      new Promise<Result>((resolve) => {
        start(async () => {
          show(change);
          saving(1);
          let done: Result;
          try {
            done = await run();
          } catch {
            done = { ok: false, error: unreachable };
          } finally {
            saving(-1);
          }
          resolve(done);
        });
      }),
    [show],
  );

  const act = useCallback(
    (action: Instant<C>) => {
      const { undo } = action;
      const notice: Change | null = action.text
        ? {
            text: action.text,
            // The notice reports a failed Undo itself.
            back: undo ? () => go(undo.change, undo.run) : undefined,
          }
        : null;
      if (notice) say(notice);
      void go(action.change, action.run).then((done) => {
        if (!done.ok) say({ text: done.error });
      });
    },
    [go, say],
  );

  return [shown, act] as const;
}
