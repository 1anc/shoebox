"use client";

import { createContext, useCallback, useMemo, useSyncExternalStore } from "react";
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
  /** How Undo puts it back, given the ids of what `run` sent. Undo is instant too. */
  undo?: { change: C; run: (undoes: string[]) => Promise<Result> };
};

/** When the list around it was loaded, for a part of it that keeps its own changes. */
export const LoadedAt = createContext(0);

/**
 * What is shown before the server's own data has it, by name. Kept outside
 * the screens, because a change can still be on its way when the owner goes to
 * another list and comes back. `savedAt`: the server's clock once it was made.
 */
type Ahead = { change: unknown; from: string; savedAt: number | null };
const all = new Map<string, Ahead[]>();
const listeners = new Set<() => void>();
const none: Ahead[] = [];
/** Long after any data from before a change can still be shown. */
const FORGET_MS = 5 * 60_000;

function put(name: string, next: (now: Ahead[]) => Ahead[]) {
  all.set(name, next(all.get(name) ?? none));
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The ids of what was sent for a change, for its Undo. */
const sentFor = new WeakMap<Promise<Result>, string[]>();

/**
 * Shows `change` at once and runs `run`. It stays until data that has it
 * arrives, or `run` fails. `from`: the list it was made in, when several show
 * the same things. `undoes`: what this answered for the change it is the Undo of.
 */
export function go(
  { name, from = "" }: { name: string; from?: string },
  change: unknown,
  run: (undoes: string[]) => Promise<Result>,
  undoes?: Promise<Result>,
): Promise<Result> {
  const mine: Ahead = { change, from, savedAt: null };
  put(name, (now) => [...now, mine]);
  const { answer, ids } = outbox.track(run, undoes && sentFor.get(undoes));
  const done = answer.then((result) => {
    const { savedAt } = outbox;
    put(name, (now) =>
      result.ok
        ? now
            .filter((a) => a.savedAt === null || a.savedAt > savedAt - FORGET_MS)
            .map((a) => (a === mine ? { ...a, savedAt } : a))
        : now.filter((a) => a !== mine),
    );
    return result;
  });
  sentFor.set(done, ids);
  return done;
}

/** What a change made in one list means for another, given the ones made after it; null: nothing. */
export type Elsewhere<C> = (change: C, later: C[]) => C | null;

/**
 * What to show: what the server sent, with the changes on top that it doesn't
 * have yet. `loadedAt` is when it was loaded, by the server's clock.
 */
export function useAhead<T, C>(
  { name, from = "" }: { name: string; from?: string },
  serverState: T,
  loadedAt: number,
  apply: (state: T, change: C) => T,
  elsewhere?: Elsewhere<C>,
) {
  const ahead = useSyncExternalStore(
    subscribe,
    () => all.get(name) ?? none,
    () => none,
  );
  return useMemo(() => {
    const left = ahead.filter((a) => a.savedAt === null || a.savedAt > loadedAt);
    const shown = left.reduce((state, a, at) => {
      const change = a.change as C;
      if (a.from === from || !elsewhere) return apply(state, change);
      const later = left.slice(at + 1).map((l) => l.change as C);
      const here = elsewhere(change, later);
      return here === null ? state : apply(state, here);
    }, serverState);
    return { shown, saving: left.some((a) => a.savedAt === null) };
  }, [ahead, serverState, loadedAt, apply, from, elsewhere]);
}

/**
 * Makes every action feel instant (architecture pattern 14, spec 1).
 *
 * `where` names what is shown; `serverState` is what the server last sent and
 * `loadedAt` when it was loaded, by the server's clock; `apply` works out what
 * the screen shows with one change on top. Returns what to show, and `act` to
 * take an action: the screen changes at once, the server confirms in the
 * background, and if it fails the screen goes back by itself and the Undo
 * notice says what went wrong in plain English. No answer at all isn't a
 * failure: the outbox tries again and, in the end, asks the owner (outbox.ts).
 *
 * Not React's `useOptimistic`: that holds up moving to another screen for as
 * long as a change is under way, which can be minutes (Issue #168).
 */
export function useInstant<T, C>(
  { name, from }: { name: string; from?: string },
  serverState: T,
  loadedAt: number,
  apply: (state: T, change: C) => T,
  elsewhere?: Elsewhere<C>,
) {
  const { shown } = useAhead({ name, from }, serverState, loadedAt, apply, elsewhere);
  const say = useUndo();

  const act = useCallback(
    (action: Instant<C>) => {
      const { undo } = action;
      const where = { name, from };
      const sent = go(where, action.change, action.run);
      const notice: Change | null = action.text
        ? {
            text: action.text,
            // The notice reports a failed Undo itself.
            back: undo ? () => go(where, undo.change, undo.run, sent) : undefined,
          }
        : null;
      const taken = notice && say(notice);
      void sent.then((done) => {
        if (done.ok) return;
        // "Archived · Undo" isn't true any more.
        taken?.();
        say({ text: done.error, problem: true });
      });
    },
    [name, from, say],
  );

  return [shown, act] as const;
}
