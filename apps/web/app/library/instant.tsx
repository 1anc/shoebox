"use client";

import { createContext, useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { outbox } from "./outbox-browser";
import { useUndo, type Change } from "./undo";

/** What every server action that changes something answers. */
export type Result = { ok: true } | { ok: false; error: string };

/**
 * One action the owner took (architecture pattern 14): what the screen shows
 * at once, the server work behind it, and the notice for it.
 */
export type Instant<C> = {
  /** Applied to the screen at once, before the server answers. */
  change: C;
  /** Sends the change (`send` in outbox-browser.ts), which also brings the real data. */
  run: () => Promise<Result>;
  /** The notice shown at once, such as "Archived". */
  text?: string;
  /** How Undo puts it back. Undo is instant too. */
  undo?: { change: C; run: () => Promise<Result> };
};

/** When the list around it was loaded, for a part of it that keeps its own changes. */
export const LoadedAt = createContext(0);

/**
 * What is shown before the server's own data has it, per list. Kept outside
 * the screens, because a change can still be on its way when the owner goes to
 * another list and comes back. `savedAt`: the server's clock once it was made.
 */
type Ahead = { change: unknown; savedAt: number | null };
const lists = new Map<string, Ahead[]>();
const listeners = new Set<() => void>();
const none: Ahead[] = [];

function put(list: string, next: (now: Ahead[]) => Ahead[]) {
  lists.set(list, next(lists.get(list) ?? none));
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Shows `change` on top of a list until data that has it arrives, or `run` fails. */
async function go(list: string, change: unknown, run: () => Promise<Result>): Promise<Result> {
  const mine: Ahead = { change, savedAt: null };
  put(list, (now) => [...now, mine]);
  const done = await run();
  put(list, (now) =>
    done.ok
      ? now.map((a) => (a === mine ? { ...a, savedAt: outbox.savedAt } : a))
      : now.filter((a) => a !== mine),
  );
  return done;
}

/**
 * Makes every action feel instant (architecture pattern 14, spec 1).
 *
 * `list` names what is shown, such as a category's id; `serverState` is what
 * the server last sent and `loadedAt` when it was loaded, by the server's
 * clock; `apply` works out what the screen shows with one change on top.
 * Returns what to show, and `act` to take an action: the screen changes at
 * once, the server confirms in the background, and if it fails the screen goes
 * back by itself and the Undo notice says what went wrong in plain English. No
 * answer at all isn't a failure: the outbox tries again and, in the end, asks
 * the owner (outbox.ts).
 *
 * Not React's `useOptimistic`: that holds up moving to another screen for as
 * long as a change is under way, which can be minutes (Issue #168).
 */
export function useInstant<T, C>(
  list: string,
  serverState: T,
  loadedAt: number,
  apply: (state: T, change: C) => T,
) {
  const ahead = useSyncExternalStore(
    subscribe,
    () => lists.get(list) ?? none,
    () => none,
  );
  const shown = useMemo(
    () =>
      ahead
        .filter((a) => a.savedAt === null || a.savedAt > loadedAt)
        .reduce((state, a) => apply(state, a.change as C), serverState),
    [ahead, serverState, loadedAt, apply],
  );
  useEffect(() => {
    if (ahead.some((a) => a.savedAt !== null && a.savedAt <= loadedAt))
      put(list, (now) => now.filter((a) => a.savedAt === null || a.savedAt > loadedAt));
  }, [ahead, list, loadedAt]);
  const say = useUndo();

  const act = useCallback(
    (action: Instant<C>) => {
      const { undo } = action;
      const notice: Change | null = action.text
        ? {
            text: action.text,
            // The notice reports a failed Undo itself.
            back: undo ? () => go(list, undo.change, undo.run) : undefined,
          }
        : null;
      const taken = notice && say(notice);
      void go(list, action.change, action.run).then((done) => {
        if (done.ok) return;
        // "Archived · Undo" isn't true any more.
        taken?.();
        say({ text: done.error });
      });
    },
    [list, say],
  );

  return [shown, act] as const;
}
