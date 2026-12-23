"use client";

import { Inbox, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CategoryLabel } from "@shoebox/ui/shoebox/category-label";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { setBookmarkCategories } from "./category-actions";
import { CategoryPickerDialog } from "./category-picker-dialog";
import { categoryIcon } from "./category-icon";
import type { LibraryBookmark, LibraryCategory } from "./types";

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

  function start() {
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
      <CategoryPickerDialog
        open={open}
        link={b.url}
        categories={categories}
        picked={picked}
        onPickedChange={setPicked}
        onClose={() => void finish()}
      />
    </div>
  );
}
