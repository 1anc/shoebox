"use client";

import { useRef, useState } from "react";
import { Dialog, DialogContent } from "@shoebox/ui/components/dialog";
import { saveNew } from "./actions";
import { setBookmarkCategories } from "./category-actions";
import { setNote } from "./save-sheet-actions";
import { whileSaving } from "./saving";
import { SaveSheet, withBoxText } from "./save-sheet";
import { justSavedRow } from "./just-saved";
import { useFrame } from "./frame";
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
  /** Called with the new bookmark's row the moment Save is pressed (Issue #114, pattern 14). */
  onShown?: (row: LibraryBookmark) => void;
  /** Takes a row shown by `onShown` back out: replaced by the saved one, or the save failed. */
  onGone?: (id: string) => void;
};

/**
 * "+ New" (spec 1b, NAV-1): one box for a link, a note, or both. The app
 * works out which (prototype: the "New" sheet).
 */
export function NewDialog({ open, onOpenChange, onSaved, onShown, onGone }: NewDialogProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The box turns into the save sheet the moment Save is pressed (spec 2.1,
  // pattern 14): `saving` until the server answers, then the saved id.
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [wasThere, setWasThere] = useState(false);
  // One id per opening of the box: pressing Save twice still saves once (SAVE-10).
  // The shell gives the box a new key each time it opens, so it starts empty
  // with a new id (Issue #69).
  const [clientSaveId] = useState(() => crypto.randomUUID());
  // Picked on the sheet, then closed before the save answered: sent after it.
  const { categories } = useFrame();
  // Ticked on the sheet: the list row shows them as soon as it is there.
  const pickedRef = useRef<string[]>([]);
  function rowFor(id: string) {
    const row = justSavedRow(text, id);
    if (!row) return null;
    const picked = pickedRef.current.flatMap((pid) => {
      const c = categories.find((x) => x.id === pid);
      return c ? [{ id: c.id, name: c.name, icon: c.icon ?? undefined }] : [];
    });
    return { ...row, categories: picked };
  }
  const leftRef = useRef<{ note: string | null; categoryIds: string[] | null } | null>(null);

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    if (!text.trim() || saving) return;
    const waitingId = `saving-${clientSaveId}`;
    const waitingRow = rowFor(waitingId);
    setError(null);
    setSaving(true);
    if (waitingRow) onShown?.(waitingRow);
    const result = await whileSaving(() => saveNew(text, clientSaveId)).catch(() => ({
      ok: false as const,
      error: "Couldn't save. Check your connection and try again.",
    }));
    onGone?.(waitingId);
    setSaving(false);
    if (!result.ok) {
      // Back to the box with the text as typed, so nothing is lost.
      setSaved(null);
      setError(result.error);
      return;
    }
    if (result.already) setWasThere(true);
    else {
      const row = rowFor(result.id);
      if (row) onShown?.(row);
    }
    setSaved(result.id);
    const left = leftRef.current;
    if (left?.note) void setNote(result.id, withBoxText(text, left.note));
    if (left?.categoryIds) void setBookmarkCategories(result.id, left.categoryIds);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Held at the top, not centred, so text filling in below never moves it. */}
      <DialogContent className="top-space-16 grid-cols-[minmax(0,1fr)] translate-y-0">
        <SaveSheet
          bookmarkId={saved}
          typed={text}
          already={wasThere}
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
          onPicked={(ids) => {
            pickedRef.current = ids;
            const id = saved ?? (saving ? `saving-${clientSaveId}` : null);
            const row = id && !wasThere ? rowFor(id) : null;
            if (row) onShown?.(row);
          }}
          onLeftWhileSaving={(picks) => {
            leftRef.current = picks;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
