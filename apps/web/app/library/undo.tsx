"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { UndoNotice } from "@shoebox/ui/shoebox/undo-notice";
import { outbox, useOutbox } from "./outbox-browser";
import { whileSaving } from "./saving";
import { askAbout, UnsavedChanges } from "./unsaved-changes";

type Result = { ok: true } | { ok: false; error: string };

/**
 * A change that just happened: its words, and how to put it back (none for a
 * plain notice). `commit` is for a change that only happens once the notice
 * has gone without Undo, such as Delete forever: it runs when the notice
 * closes or a newer notice replaces it.
 */
export type Change = {
  text: string;
  back?: () => Promise<Result>;
  commit?: () => Promise<Result>;
  /** Something went wrong: it never takes the place of another that did. */
  problem?: boolean;
  /** How long the notice stays, when not the usual 15 seconds. */
  seconds?: number;
};

const UndoContext = createContext<(change: Change) => () => void>(() => () => {});

/**
 * Shows the Undo notice for a change (spec 1, design-decisions.md: 15 seconds,
 * waits while pointed at). One notice for the whole frame, so a category
 * change and a bookmark change never show two at once; the newest replaces it.
 * Answers how to take the notice away again, when it isn't true any more.
 */
export function useUndo() {
  return useContext(UndoContext);
}

/**
 * Says what went wrong where the owner is: beside the box or button (`inline`)
 * while that is on screen, and otherwise in a notice. An answer can come long
 * after a screen was closed (Issue #168).
 */
export function useTell() {
  const say = useUndo();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  return useCallback(
    (error: string, inline: (error: string) => void) => {
      if (here.current) inline(error);
      else say({ text: error, problem: true });
    },
    [say],
  );
}

// On the phone, above the tab bar (as in the prototype). "!" because the
// notice's own bottom comes later in the CSS. While selecting, it moves
// above the selection bar when they'd meet (--notice-above-bar, set by SelectionBar).
const PLACE =
  "bottom-[var(--notice-above-bar,calc(var(--tabbar-h)+var(--space-4)))]! lg:bottom-[var(--notice-above-bar,var(--space-4))]!";

// One that stays on the phone until the owner acts also keeps clear of the
// round "+" button, which a passing notice may cover.
const PLACE_STAYS =
  "bottom-[var(--notice-above-bar,calc(var(--tabbar-h)+var(--space-4)+var(--tap)+var(--space-3)))]! lg:bottom-[var(--notice-above-bar,var(--space-4))]!";

export function UndoProvider({ account, children }: { account: string; children: ReactNode }) {
  const [shown, setShown] = useState<Change | null>(null);
  // The change on screen, read by the callbacks below without re-creating them.
  const current = useRef<Change | null>(null);

  // Plain notices that wait for one with a `commit` to go: replacing that one
  // would run its Delete forever at once, and take its Undo away.
  const queued = useRef<Change[]>([]);

  const put = useCallback((change: Change | null) => {
    const before = current.current;
    current.current = change;
    setShown(change);
    if (!before?.commit) return;
    // Until the server answers, closing or reloading the page asks first, so a
    // reload can't show the screen from before the change (Issue 113).
    void whileSaving(before.commit).then((done) => {
      if (done.ok || !done.error) return;
      const problem = { text: done.error, problem: true };
      if (current.current?.commit || current.current?.problem) queued.current.push(problem);
      else {
        current.current = problem;
        setShown(problem);
      }
    });
  }, []);
  const close = useCallback(() => put(queued.current.shift() ?? null), [put]);
  const show = useCallback(
    (change: Change) => {
      // No words: the owner is already being asked about this change (outbox.ts).
      if (!change.text) return () => {};
      const now = current.current;
      const waits = now?.commit && !change.back && !change.commit;
      if (waits || (now?.problem && change.problem)) queued.current.push(change);
      else put(change);
      return () => {
        if (current.current === change) close();
        else queued.current = queued.current.filter((c) => c !== change);
      };
    },
    [put, close],
  );

  const router = useRouter();
  const { late, deleting, resuming, asking } = useOutbox();
  useEffect(() => {
    // Straight after an answer, so what the screen already shows stays until
    // the server's own data has arrived (architecture pattern 14).
    outbox.onSaved = () => startTransition(() => router.refresh());
    outbox.onSay = (text) => void show({ text, problem: true });
    outbox.onCaughtUp = () => {
      if (!current.current) show({ text: "Everything is saved", seconds: 4 });
    };
    void outbox.adopt(account);
  }, [router, show, account]);
  const waiting = deleting
    ? "Not deleted yet. Checking…"
    : late === 1
      ? "Not saved yet. Trying again…"
      : late
        ? `${late} changes not saved yet. Trying again…`
        : resuming
          ? "Saving…"
          : null;

  const [looking, setLooking] = useState(false);
  const asked = askAbout(asking, () => setLooking(true));

  const back = shown?.back;
  return (
    <UndoContext.Provider value={show}>
      {children}
      <UndoNotice
        text={shown?.text ?? null}
        waiting={waiting}
        choice={asked}
        seconds={shown?.seconds}
        onClose={close}
        className={waiting || (asked && !shown) ? PLACE_STAYS : PLACE}
        onUndo={
          back
            ? () => {
                // Undone: whatever was waiting for the notice to go never happens.
                current.current = null;
                void whileSaving(back).then((done) => {
                  if (!done.ok) show({ text: done.error, problem: true });
                });
              }
            : undefined
        }
      />
      <UnsavedChanges changes={asking} open={looking} onOpenChange={setLooking} say={show} />
    </UndoContext.Provider>
  );
}
