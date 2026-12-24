"use client";

import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { Button } from "@shoebox/ui/components/button";
import { CategoryPicker } from "@shoebox/ui/shoebox/category-picker";
import { useManage } from "./category-manager";
import { categoryGlyph } from "./category-icon";
import type { LibraryCategory } from "./types";
import { useCategoryGuesses } from "./use-category-guesses";

/**
 * The box around the category picker: never taller than the window. The
 * picker's list scrolls inside it, so the search box, × and Done stay in view
 * (Issue 135). It is held near the top, so it doesn't jump when the list
 * changes length. Use it for every dialog that holds the picker.
 */
export function PickerDialogContent({ children }: { children: ReactNode }) {
  return (
    <DialogContent
      // In a short window (a phone on its side) the room goes to the list.
      className="top-(--dialog-top) flex max-h-(--dialog-max-h) translate-y-0 flex-col overflow-y-auto short:p-space-4"
    >
      {children}
    </DialogContent>
  );
}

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
      <PickerDialogContent>
        <DialogHeader>
          <DialogTitle>Categories</DialogTitle>
          <DialogDescription className="short:sr-only">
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
          onCreate={create}
        />
        {created ? (
          <p className="type-small flex items-center gap-space-2 text-ink-2" role="status">
            <span className="min-w-0 flex-1 truncate">Created “{created.name}”</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => manage.chooseIconAfterCreate(created)}
            >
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
      </PickerDialogContent>
    </Dialog>
  );
}
