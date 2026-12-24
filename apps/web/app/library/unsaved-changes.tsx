"use client";

import { useState } from "react";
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
import { ChoiceNotice } from "@shoebox/ui/shoebox/undo-notice";
import { typedText, type Kept } from "./outbox";
import { outbox } from "./outbox-browser";
import { useUndo } from "./undo";

/**
 * Asks about changes that couldn't be saved (spec 1, Issue #168): a notice
 * that stays until the owner chooses, and a list with everything they typed.
 * "Don't save" has Undo, like everything else that takes something away.
 */
export function UnsavedChanges({
  changes,
  hidden,
  className,
}: {
  changes: Kept[];
  /** Another notice has the spot right now. */
  hidden: boolean;
  className?: string;
}) {
  const say = useUndo();
  const [looking, setLooking] = useState(false);
  const one = changes.length === 1 ? changes[0]! : null;
  const many = `${changes.length} changes weren't saved`;
  const ids = changes.map((c) => c.id);

  function saveNow() {
    setLooking(false);
    outbox.saveNow(ids);
  }
  function drop() {
    setLooking(false);
    const gone = outbox.drop(ids);
    say({
      text: one ? "Change not saved" : `${gone.length} changes not saved`,
      back: async () => {
        outbox.putBack(gone);
        return { ok: true };
      },
    });
  }

  if (!changes.length) return null;
  const details = { label: one ? "Details" : "See them", onClick: () => setLooking(true) };
  return (
    <>
      {hidden || looking ? null : (
        <ChoiceNotice
          text={one ? `Not saved: ${one.label}` : many}
          actions={one ? [details, { label: "Save now", onClick: saveNow }] : [details]}
          className={className}
        />
      )}
      <Dialog open={looking} onOpenChange={setLooking}>
        <DialogContent className="grid-cols-[minmax(0,1fr)]">
          <DialogHeader className="text-left">
            <DialogTitle>{one ? "This change wasn't saved" : many}</DialogTitle>
            <DialogDescription>
              {one ? "Shoebox couldn't save it. It stays" : "Shoebox couldn't save them. They stay"}{" "}
              here until you choose.
            </DialogDescription>
          </DialogHeader>
          <ul aria-label="Not saved" className="flex max-h-64 flex-col gap-space-2 overflow-y-auto">
            {changes.map((c) => (
              <li key={c.id} className="rounded-md border border-line p-space-3">
                <p className="type-body wrap-anywhere">{c.label}</p>
                {typedText(c) ? (
                  <p className="type-small wrap-anywhere whitespace-pre-line text-ink-2 select-text">
                    {typedText(c)}
                  </p>
                ) : null}
                {c.why ? <p className="type-small text-danger">{c.why}</p> : null}
                {c.unsure ? (
                  <p className="type-small text-ink-2">
                    The connection broke while this was being saved, so it may be saved already.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          <DialogFooter className="flex-row justify-between sm:justify-between">
            <DangerButton onClick={drop}>Don&apos;t save</DangerButton>
            <Button onClick={saveNow}>{one ? "Save now" : "Save all now"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
