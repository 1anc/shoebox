"use client";

import { Info } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { Textarea } from "@shoebox/ui/components/textarea";
import { Icon } from "@shoebox/ui/icon";
import { saveNew } from "./actions";
import { SaveSheet } from "./save-sheet";
import { justSavedRow } from "./just-saved";
import type { LibraryBookmark } from "./types";

type NewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Called with the saved bookmark's id when the owner presses "Open it", so it
   * opens in the panel.
   * `openedExisting`: The owner pressed "Open it" on a link already in the library,
   * which counts as opening it (spec 6.2); a new save showing itself doesn't.
   */
  onSaved: (id: string, openedExisting?: boolean) => void;
  /** Called with the new bookmark's row the moment the server has saved it (Issue #114). */
  onShown?: (row: LibraryBookmark) => void;
};

/**
 * "+ New" (spec 1b, NAV-1): one box for a link, a note, or both. The app
 * works out which (prototype: the "New" sheet).
 */
export function NewDialog({ open, onOpenChange, onSaved, onShown }: NewDialogProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Set when the link was already in the library (spec 2.1, Issue #73).
  const [already, setAlready] = useState<{ id: string; noteAdded: boolean } | null>(null);
  // The bookmark just saved: the box turns into the save sheet (spec 2.1).
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  // One id per opening of the box: pressing Save twice still saves once (SAVE-10).
  // The shell gives the box a new key each time it opens, so it starts empty
  // with a new id (Issue #69).
  const [clientSaveId] = useState(() => crypto.randomUUID());

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    startSaving(async () => {
      const result = await saveNew(text, clientSaveId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.already) {
        setError(null);
        setAlready({ id: result.id, noteAdded: result.noteAdded });
        return;
      }
      setSaved(result.id);
      // The list shows it now, before it reloads, so Open it has a row to open.
      const row = justSavedRow(text, result.id);
      if (row) onShown?.(row);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-[minmax(0,1fr)]">
        {saved ? (
          <SaveSheet
            bookmarkId={saved}
            typed={text}
            onOpenIt={() => {
              onOpenChange(false);
              onSaved(saved);
            }}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <form onSubmit={save} className="flex flex-col gap-space-4">
            <DialogHeader className="text-left">
              <DialogTitle>New</DialogTitle>
              <DialogDescription className="flex items-start gap-space-2">
                <Icon icon={Info} size="sm" className="mt-0.5 flex-none" />A link becomes a
                bookmark. Text becomes a note. Both: the link is saved and the text is its note.
              </DialogDescription>
            </DialogHeader>
            <Textarea
              aria-label="Link or note"
              placeholder="Paste a link or start writing"
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setAlready(null);
              }}
              onKeyDown={(e) => {
                // Ctrl+Enter or ⌘+Enter saves, as in most note boxes.
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(e);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "new-error" : undefined}
              autoFocus
            />
            {error ? (
              <p id="new-error" role="alert" className="type-small text-destructive">
                {error}
              </p>
            ) : null}
            {already ? (
              <p role="status" className="type-small text-ink-2">
                Already in your library.{" "}
                {already.noteAdded ? "Your note was added to it." : "Nothing new to add."}
              </p>
            ) : null}
            <DialogFooter>
              {already ? (
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onSaved(already.id, true);
                  }}
                >
                  Open it
                </Button>
              ) : (
                <Button type="submit" disabled={saving || !text.trim()}>
                  {saving ? "Saving…" : "Save"}
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
