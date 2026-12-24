"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent } from "@shoebox/ui/components/dialog";
import { SaveSheet } from "./save-sheet";
import { justSavedRow } from "./just-saved";
import { useFrame } from "./frame";
import type { Rest } from "./outbox";
import { outbox, send, useOutbox } from "./outbox-browser";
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
  /** Called with the new bookmark's row the moment the save answers (Issue #114, pattern 14). */
  onShown?: (row: LibraryBookmark) => void;
  /** Takes a row shown by `onShown` back out: it went to Trash. */
  onGone?: (id: string) => void;
};

/**
 * "+ New" (spec 1b, NAV-1, NAV-3): one box for a link, a note, or both. The
 * app works out which. Categories and a Note can be filled in before Save,
 * and Save changes only the status line (the owner: nothing jumps).
 */
export function NewDialog({ open, onOpenChange, onSaved, onShown, onGone }: NewDialogProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  // `saving` until the server answers, then the saved id (pattern 14).
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [wasThere, setWasThere] = useState(false);
  // One id per opening of the box: pressing Save twice still saves once (SAVE-10).
  // The shell gives the box a new key each time it opens, so it starts empty
  // with a new id (Issue #69).
  const [clientSaveId] = useState(() => crypto.randomUUID());
  const { categories } = useFrame();
  // Ticked on the sheet: the list row shows them as soon as it is there.
  const pickedRef = useRef<string[]>([]);
  // Everything on the box is kept with its save until it is settled (Issue #168).
  const restRef = useRef<Rest>({ note: "", categoryIds: [] });
  const { box } = useOutbox();
  useEffect(() => {
    if (!open) return;
    outbox.setBox(clientSaveId);
    return () => outbox.setBox(null);
  }, [open, clientSaveId]);
  useEffect(() => outbox.attach(clientSaveId, text, restRef.current), [clientSaveId, text]);

  function rowFor(id: string) {
    const row = justSavedRow(text, id);
    if (!row) return null;
    const picked = pickedRef.current.flatMap((pid) => {
      const c = categories.find((x) => x.id === pid);
      return c ? [{ id: c.id, name: c.name, icon: c.icon ?? undefined }] : [];
    });
    return { ...row, categories: picked };
  }

  async function save() {
    if (!text.trim() || saving) return;
    setError(null);
    setSaving(true);
    // Saving again after no answer: the copy that was kept is this one.
    outbox.forget(clientSaveId);
    const label = /https?:\/\//i.test(text) ? "New link" : "New note";
    const sent = send(label, "saveNew", text, clientSaveId);
    outbox.attach(clientSaveId, text, restRef.current);
    const result = await sent;
    setSaving(false);
    if (!result.ok) {
      // Back to the box with everything as it was, so nothing is lost. If the
      // box was closed meanwhile, the outbox keeps the text and asks about it.
      setError(result.error || null);
      return;
    }
    if (result.already) setWasThere(true);
    else {
      const row = rowFor(result.id);
      if (row) onShown?.(row);
    }
    setSaved(result.id);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Held near the top, not centred, so text filling in below never moves
          it; it scrolls inside when it is taller than a small screen. */}
      <DialogContent className="top-(--dialog-top) max-h-(--dialog-max-h) grid-cols-[minmax(0,1fr)] translate-y-0 overflow-y-auto">
        <SaveSheet
          bookmarkId={saved}
          typed={text}
          already={wasThere}
          waiting={box}
          editing={
            saved || saving
              ? undefined
              : {
                  text,
                  onText: setText,
                  onSave: () => void save(),
                  error,
                }
          }
          onOpenIt={() => {
            onOpenChange(false);
            if (saved) onSaved(saved, wasThere);
          }}
          onClose={() => onOpenChange(false)}
          onTrashed={(id) => onGone?.(id)}
          onPicked={(ids) => {
            pickedRef.current = ids;
            const row = saved && !wasThere ? rowFor(saved) : null;
            if (row) onShown?.(row);
          }}
          onFilled={(rest) => {
            restRef.current = rest;
            outbox.attach(clientSaveId, text, rest);
          }}
          onSentRest={() => outbox.forget(clientSaveId)}
        />
      </DialogContent>
    </Dialog>
  );
}
