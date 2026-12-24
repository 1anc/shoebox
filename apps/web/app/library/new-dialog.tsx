"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent } from "@shoebox/ui/components/dialog";
import { saveNew } from "./actions";
import { addToBookmark } from "./save-sheet-actions";
import { whileSaving } from "./saving";
import { SaveSheet } from "./save-sheet";
import { justSavedRow } from "./just-saved";
import { useFrame } from "./frame";
import type { LibraryBookmark } from "./types";

/** What was in a box when it closed on a save that then failed (pattern 14). */
export type NewDraft = { text: string; note: string | null; categoryIds: string[] };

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
  /** What was typed when the box last closed on a save that then failed, to start with. */
  draft?: NewDraft | null;
  /** The box was closed and then its save failed: keep the text and say so (pattern 14). */
  onLost?: (draft: NewDraft, error: string) => void;
};

/**
 * "+ New" (spec 1b, NAV-1, NAV-3): one box for a link, a note, or both. The
 * app works out which. Categories and a Note can be filled in before Save,
 * and Save changes only the status line (the owner: nothing jumps).
 */
export function NewDialog({
  open,
  onOpenChange,
  onSaved,
  onShown,
  onGone,
  draft = null,
  onLost,
}: NewDialogProps) {
  const [text, setText] = useState(draft?.text ?? "");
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
  const pickedRef = useRef<string[]>(draft?.categoryIds ?? []);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  // The box closed before the bookmark was known: what to add once it is.
  const leftRef = useRef<{ note: string | null; categoryIds: string[] } | null>(null);
  const savedRef = useRef<string | null>(null);

  function rowFor(id: string) {
    const row = justSavedRow(text, id);
    if (!row) return null;
    const picked = pickedRef.current.flatMap((pid) => {
      const c = categories.find((x) => x.id === pid);
      return c ? [{ id: c.id, name: c.name, icon: c.icon ?? undefined }] : [];
    });
    return { ...row, categories: picked };
  }

  function addLeft(id: string) {
    const left = leftRef.current;
    leftRef.current = null;
    if (!left || (!left.categoryIds.length && !left.note?.trim())) return;
    void whileSaving(() => addToBookmark(id, left.categoryIds, left.note ?? ""));
  }

  async function save() {
    if (!text.trim() || saving) return;
    setError(null);
    setSaving(true);
    const result = await whileSaving(() => saveNew(text, clientSaveId)).catch(() => ({
      ok: false as const,
      error: "Couldn't save. Check your connection and try again.",
    }));
    setSaving(false);
    if (!result.ok) {
      // Back to the box with everything as it was, so nothing is lost; or,
      // if the box was closed meanwhile, say so and keep the text for next time.
      if (!openRef.current) {
        const left = leftRef.current;
        leftRef.current = null;
        onLost?.(
          { text, note: left?.note ?? null, categoryIds: left?.categoryIds ?? [] },
          result.error,
        );
      }
      setError(result.error);
      return;
    }
    if (result.already) setWasThere(true);
    else {
      const row = rowFor(result.id);
      if (row) onShown?.(row);
    }
    savedRef.current = result.id;
    setSaved(result.id);
    addLeft(result.id);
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
          startWith={draft}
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
          onLeftWhileSaving={(picks) => {
            leftRef.current = picks;
            if (savedRef.current) addLeft(savedRef.current);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
