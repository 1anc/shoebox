"use client";

import { useRef } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { DangerButton } from "@shoebox/ui/shoebox/danger-button";
import { typedText, type Kept } from "./outbox";
import { outbox } from "./outbox-browser";
import type { Change } from "./undo";

const howMany = (changes: Kept[]) => `${changes.length} changes weren't saved`;

/** The notice that asks, with everything they typed one press away. */
export function askAbout(changes: Kept[], look: () => void) {
  if (!changes.length) return null;
  if (changes.length > 1)
    return { text: howMany(changes), actions: [{ label: "See them", onClick: look }] };
  const [{ id, label }] = changes as [Kept];
  return {
    text: `Not saved: ${label}`,
    actions: [
      { label: "Details", onClick: look },
      { label: "Save now", onClick: () => outbox.saveNow([id]) },
    ],
  };
}

/**
 * Asks about changes that couldn't be saved (spec 1, Issue #168), showing
 * everything the owner typed. "Don't save" has Undo, like everything else that
 * takes something away.
 */
export function UnsavedChanges({
  changes,
  open,
  onOpenChange,
  say,
}: {
  changes: Kept[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  say: (change: Change) => void;
}) {
  const save = useRef<HTMLButtonElement>(null);
  /** What had the focus before, usually the notice's button. */
  const from = useRef<HTMLElement | null>(null);
  const one = changes.length === 1 ? changes[0]! : null;
  const ids = changes.map((c) => c.id);
  const refused = changes.some((c) => c.why);

  function saveNow() {
    onOpenChange(false);
    outbox.saveNow(ids);
  }
  function drop() {
    onOpenChange(false);
    const gone = outbox.drop(ids);
    say({
      text: one ? "Change not saved" : `${gone.length} changes not saved`,
      back: async () => {
        outbox.putBack(gone);
        return { ok: true };
      },
    });
  }

  return (
    <Dialog open={open && changes.length > 0} onOpenChange={onOpenChange}>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)]"
        // Enter must never throw something away by accident.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          from.current = document.activeElement as HTMLElement | null;
          save.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // The notice it was opened from is gone once something was chosen.
          const back = outbox.read().asking.length ? from.current : null;
          if (back?.isConnected) return back.focus();
          const title = document.querySelector<HTMLElement>("main h1");
          if (title) title.tabIndex = -1;
          title?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle>{one ? "This change wasn't saved" : howMany(changes)}</DialogTitle>
          <DialogDescription>
            {refused
              ? `Shoebox couldn't save ${one ? "it" : "them"}.`
              : `Shoebox lost the connection before ${one ? "it was" : "they were"} saved.`}{" "}
            {one ? "It stays" : "They stay"} here until you choose.
          </DialogDescription>
        </DialogHeader>
        <ul aria-label="Not saved" className="flex max-h-64 flex-col gap-space-2 overflow-y-auto">
          {changes.map((c) => (
            <li key={c.id} className="rounded-md border border-line p-space-3">
              <p className="type-body wrap-anywhere">{c.label}</p>
              {c.why ? <p className="type-small text-danger">{c.why}</p> : null}
              {c.unsure ? (
                <p className="type-small text-ink-2">
                  The connection broke while this was being saved, so it may be saved already.
                </p>
              ) : null}
              {typedText(c) ? (
                <p className="type-small wrap-anywhere whitespace-pre-line text-ink-2 select-text">
                  {typedText(c)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        <DialogFooter className="flex-row justify-between sm:justify-between">
          <DangerButton onClick={drop}>{one ? "Don't save" : "Don't save any"}</DangerButton>
          <Button ref={save} onClick={saveNow}>
            {one ? "Save now" : "Save all now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
