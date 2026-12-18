"use client";

import { Inbox, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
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
import { CategoryLabel } from "@shoebox/ui/shoebox/category-label";
import { CategoryPicker } from "@shoebox/ui/shoebox/category-picker";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { createCategory, setBookmarkCategories } from "./category-actions";
import { useManage } from "./category-manager";
import { categoryGlyph, categoryIcon } from "./category-icon";
import type { LibraryBookmark, LibraryCategory } from "./types";

/** How many recent and frequent categories the picker offers before anything is typed. */
const SUGGESTIONS = 6;

/**
 * A bookmark's categories on the Details tab, with the shared picker to
 * change them (Issue #10). Closing the picker keeps what was ticked, the same
 * as the save sheet (spec 2.1): there is nothing to confirm.
 */
export function CategoryEditor({
  bookmark: b,
  categories,
}: {
  bookmark: LibraryBookmark;
  categories: LibraryCategory[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const current = b.categories.flatMap((c) => (c.id ? [c.id] : []));
  const [picked, setPicked] = useState<string[]>(current);
  const [problem, setProblem] = useState<string | null>(null);
  const [extra, setExtra] = useState<LibraryCategory[]>([]);
  // The category just made here, offered an icon (spec 2.1, the owner's option A).
  const [created, setCreated] = useState<LibraryCategory | null>(null);
  const manage = useManage();
  const all = [...categories, ...extra.filter((e) => !categories.some((c) => c.id === e.id))];

  function start() {
    setCreated(null);
    setPicked(current);
    setProblem(null);
    setOpen(true);
  }

  async function finish() {
    setOpen(false);
    const same = picked.length === current.length && picked.every((id) => current.includes(id));
    if (same) return;
    const result = await setBookmarkCategories(b.id, picked);
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    router.refresh();
  }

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
    <div className="flex flex-col gap-space-2">
      <div className="flex flex-wrap items-center gap-x-space-3 gap-y-space-2">
        {b.categories.length ? (
          b.categories.map((c) => (
            <CategoryLabel key={c.id ?? c.name} name={c.name} icon={categoryIcon(c.icon)} />
          ))
        ) : (
          <CategoryLabel name="Inbox" icon={Inbox} />
        )}
        <Chip
          label={b.categories.length ? "Change" : "Add a category"}
          icon={Plus}
          onClick={start}
        />
      </div>
      {problem ? (
        <p role="alert" className="type-small text-danger">
          {problem}
        </p>
      ) : null}
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : void finish())}>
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
            onPickedChange={setPicked}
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
            <Button onClick={() => void finish()}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
