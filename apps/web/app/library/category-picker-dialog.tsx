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
import { CategoryPicker } from "@shoebox/ui/shoebox/category-picker";
import { createCategory } from "./category-actions";
import { useManage } from "./category-manager";
import { categoryGlyph } from "./category-icon";
import type { LibraryCategory } from "./types";

/** How many recent and frequent categories the picker offers before anything is typed. */
const SUGGESTIONS = 6;

/**
 * The shared category picker in a dialog (Issue #10), for the Details tab and
 * the save sheet. Closing it keeps what was ticked (spec 2.1): there is
 * nothing to confirm, so Done and closing both call `onClose`.
 */
export function CategoryPickerDialog({
  open,
  categories,
  picked,
  onPickedChange,
  onClose,
}: {
  open: boolean;
  categories: LibraryCategory[];
  picked: string[];
  onPickedChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [extra, setExtra] = useState<LibraryCategory[]>([]);
  // The category just made here, offered an icon (spec 2.1, the owner's option A).
  const [created, setCreated] = useState<LibraryCategory | null>(null);
  const manage = useManage();
  const all = [...categories, ...extra.filter((e) => !categories.some((c) => c.id === e.id))];

  async function create(name: string, parentId: string | null) {
    const made = await createCategory(name, parentId);
    if ("id" in made) {
      const c = {
        id: made.id,
        name: name.trim(),
        parent_id: parentId,
        icon: "",
        pinned: false,
        count: 0,
      };
      setExtra((e) => [...e, c]);
      setCreated(c);
    }
    return made;
  }

  // Most-used first. Recently used comes with the Save history (#16).
  const suggested = [...all]
    .sort((x, y) => y.count - x.count)
    .slice(0, SUGGESTIONS)
    .map((c) => c.id);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) return;
        setCreated(null);
        onClose();
      }}
    >
      <DialogContent>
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
      </DialogContent>
    </Dialog>
  );
}
