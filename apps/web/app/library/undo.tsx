"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { UndoNotice } from "@shoebox/ui/shoebox/undo-notice";
import { whileSaving } from "./saving";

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
};

const UndoContext = createContext<(change: Change) => void>(() => {});

/**
 * Shows the Undo notice for a change (spec 1, design-decisions.md: 15 seconds,
 * waits while pointed at). One notice for the whole frame, so a category
 * change and a bookmark change never show two at once; the newest replaces it.
 */
export function useUndo() {
  return useContext(UndoContext);
}

export function UndoProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Change | null>(null);
  // The change on screen, read by the callbacks below without re-creating them.
  const current = useRef<Change | null>(null);

  const finish = useCallback((change: Change | null) => {
    const commit = change?.commit;
    if (!commit) return;
    // Until the server answers, closing or reloading the page asks first, so a
    // reload can't show the screen from before the change (Issue 113).
    void whileSaving(commit).then((done) => {
      if (!done.ok) {
        current.current = { text: done.error };
        setShown(current.current);
      }
    });
  }, []);
  const show = useCallback(
    (change: Change) => {
      finish(current.current);
      current.current = change;
      setShown(change);
    },
    [finish],
  );
  const close = useCallback(() => {
    finish(current.current);
    current.current = null;
    setShown(null);
  }, [finish]);

  const back = shown?.back;
  return (
    <UndoContext.Provider value={show}>
      {children}
      <UndoNotice
        text={shown?.text ?? null}
        onClose={close}
        // On the phone, above the tab bar (as in the prototype). "!" because the
        // notice's own bottom comes later in the CSS. While selecting, it moves
        // above the selection bar when they'd meet (--notice-above-bar, set by SelectionBar).
        className="bottom-[var(--notice-above-bar,calc(var(--tabbar-h)+var(--space-4)))]! lg:bottom-[var(--notice-above-bar,var(--space-4))]!"
        onUndo={
          back
            ? () => {
                // Undone: whatever was waiting for the notice to go never happens.
                current.current = null;
                void whileSaving(back).then((done) => {
                  if (!done.ok) show({ text: done.error });
                });
              }
            : undefined
        }
      />
    </UndoContext.Provider>
  );
}
