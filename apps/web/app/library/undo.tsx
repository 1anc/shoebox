"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { UndoNotice } from "@shoebox/ui/shoebox/undo-notice";

type Result = { ok: true } | { ok: false; error: string };

/** A change that just happened: its words, and how to put it back (none for a plain notice). */
export type Change = { text: string; back?: () => Promise<Result> };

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
  const close = useCallback(() => setShown(null), []);
  const back = shown?.back;
  return (
    <UndoContext.Provider value={setShown}>
      {children}
      <UndoNotice
        text={shown?.text ?? null}
        onClose={close}
        // On the phone, above the tab bar (as in the prototype). "!" because the
        // notice's own bottom comes later in the CSS.
        className="bottom-[calc(var(--tabbar-h)+var(--space-4))]! lg:bottom-space-4!"
        onUndo={
          back
            ? () => {
                void back().then((done) => {
                  if (!done.ok) setShown({ text: done.error });
                });
              }
            : undefined
        }
      />
    </UndoContext.Provider>
  );
}
