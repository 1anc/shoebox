import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Icon } from "@shoebox/ui/icon";
import { CategoryPicker, type PickerCategory } from "@shoebox/ui/shoebox/category-picker";
import { iconByName } from "@shoebox/ui/shoebox/icon-search";
import { sheet, type SheetStart } from "./sheet-bridge";

/**
 * The phone's save sheet (spec 2.1). The bookmark is already saved when it
 * appears, so its header says so. Picking categories or writing in the note
 * box is kept as the owner goes: Done, Back or swiping it away all keep the
 * bookmark with what was picked; only × takes the save back (SAVE-3, SAVE-6).
 */
export function SaveSheet() {
  const [start] = useState<SheetStart | null>(() => sheet.start());
  const [extra, setExtra] = useState<PickerCategory[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    sheet.update({ categoryIds: picked, note });
  }, [picked, note]);

  if (!start) return null;
  const categories: PickerCategory[] = [
    ...start.categories.map((c) => ({ ...c, icon: iconByName(c.icon) })),
    ...extra,
  ];

  async function create(name: string, parentId: string | null) {
    const made = await sheet.create(name, parentId);
    if ("id" in made) {
      setExtra((e) => [...e, { id: made.id, name: name.trim(), parent_id: parentId }]);
    }
    return made;
  }

  return (
    // Tapping above the sheet closes it and keeps the save, like swiping it away (SAVE-3).
    <div
      className="flex h-dvh flex-col justify-end pt-space-12"
      onClick={(e) => e.target === e.currentTarget && sheet.done()}
    >
      <main className="flex max-h-full flex-col gap-space-4 rounded-t-xl border-t border-line bg-background px-gutter pt-space-4 pb-space-6 shadow-lg">
        <header className="flex items-start gap-space-2">
          <div className="flex min-w-0 flex-1 flex-col gap-space-1">
            <h1 className="type-heading">
              {start.kind === "note" ? "Saved as a note" : "Saved to library"}
            </h1>
            <p className="type-meta truncate text-ink-3">{start.title}</p>
            {!start.connected && (
              <p className="type-small text-ink-3">
                Kept on this phone. Open Shoebox to connect it, and it will upload.
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Cancel: don't save"
            onClick={() => sheet.cancel()}
          >
            <Icon icon={X} />
          </Button>
        </header>

        <div className="flex min-h-0 flex-col gap-space-2 overflow-y-auto">
          <h2 className="type-label text-ink-3">Categories</h2>
          <CategoryPicker
            categories={categories}
            picked={picked}
            onPickedChange={setPicked}
            suggested={start.suggested}
            onCreate={create}
          />
        </div>

        <label className="flex flex-col gap-space-2">
          <span className="type-label text-ink-3">What caught your eye?</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            className="type-body rounded-md border border-input bg-field px-space-3 py-space-2 shadow-xs outline-none focus:border-ring focus:ring-3 focus:ring-ring/50"
          />
        </label>

        <Button type="button" onClick={() => sheet.done()}>
          Done
        </Button>
      </main>
    </div>
  );
}
