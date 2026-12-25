"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { Button } from "@shoebox/ui/components/button";
import { CategoryPicker, type NewCategoryIdea } from "@shoebox/ui/shoebox/category-picker";
import { useManage } from "./category-manager";
import { categoryGlyph } from "./category-icon";
import type { LibraryCategory } from "./types";
import { useCategoryGuesses } from "./use-category-guesses";

/**
 * The shared category picker in a dialog (Issue #10), for the Details tab and
 * the save sheet. Closing it keeps what was ticked (spec 2.1): there is
 * nothing to confirm, so Done and closing both call `onClose`.
 */
export function CategoryPickerDialog({
  open,
  bookmarkId,
  title,
  offered = [],
  ideas,
  onIdeaAdded,
  onIdeaSkipped,
  categories,
  picked,
  onPickedChange,
  onClose,
}: {
  open: boolean;
  /** The bookmark the categories are for, which the guesses come from (spec 2.1). */
  bookmarkId: string | null;
  /** Its title, or null while its details are still coming (after a save). */
  title: string | null;
  /** Categories already offered where the picker was opened from, so not again here. */
  offered?: string[];
  /** New categories the AI suggests for it (spec 4.4), where they aren't shown already. */
  ideas?: NewCategoryIdea[];
  onIdeaAdded?: (ideaId: string, categoryId: string) => void;
  onIdeaSkipped?: (ideaId: string) => void;
  categories: LibraryCategory[];
  picked: string[];
  onPickedChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  // The category just made here, offered an icon (spec 2.1, the owner's option A).
  const [created, setCreated] = useState<LibraryCategory | null>(null);
  const manage = useManage();
  const all = categories;

  // The new category shows (and is ticked) at once; the server makes it
  // behind (architecture pattern 14), and a refusal takes it away with a notice.
  async function create(name: string, parentId: string | null) {
    const made = manage.create(name, parentId);
    if ("error" in made) return made;
    setCreated(made.category);
    return { id: made.category.id };
  }

  // Only while it is ticked, and gone if the server refused it.
  const made =
    created && picked.includes(created.id) ? all.find((c) => c.id === created.id) : undefined;
  const parent = made?.parent_id ? all.find((c) => c.id === made.parent_id) : undefined;
  const guesses = useCategoryGuesses(bookmarkId, title, all, open);
  const suggested = guesses.filter((id) => !offered.includes(id));

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) return;
        setCreated(null);
        onClose();
      }}
    >
      {/* Held at the top like the "+ New" box, so it grows downwards and the chips stay
          under the finger; it scrolls inside when it is taller than a small screen. */}
      <DialogContent className="top-(--dialog-top) max-h-(--dialog-max-h) grid-cols-[minmax(0,1fr)] translate-y-0 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Categories</DialogTitle>
          <DialogDescription>
            Tick any number. With none ticked, it stays in the Inbox.
          </DialogDescription>
        </DialogHeader>
        <CategoryPicker
          categories={all.map((c) => ({
            id: c.id,
            name: c.name,
            parent_id: c.parent_id,
            ...categoryGlyph(c.icon),
          }))}
          picked={picked}
          onPickedChange={onPickedChange}
          suggested={suggested}
          ideas={ideas}
          onIdeaAdded={onIdeaAdded}
          onIdeaSkipped={onIdeaSkipped}
          onCreate={create}
        />
        {made ? (
          <p className="type-small flex min-w-0 items-center gap-space-2 text-ink-2" role="status">
            <span className="min-w-0 flex-1 wrap-break-word">
              Created “{made.name}”{parent ? ` in ${parent.name}` : ""}
            </span>
            <Button size="sm" variant="outline" onClick={() => manage.chooseIconAfterCreate(made)}>
              Choose icon
            </Button>
          </p>
        ) : null}
        <DialogFooter>
          <Button
            onClick={() => {
              setCreated(null);
              onClose();
            }}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
