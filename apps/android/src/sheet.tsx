import { ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { CategoryPicker, type PickerCategory } from "@shoebox/ui/shoebox/category-picker";
import { iconByName } from "@shoebox/ui/shoebox/icon-search";
import { useDeviceGuesses } from "@shoebox/ui/shoebox/use-device-guesses";
import { bannerText, sharedPage, shareKey, todayText, waitingMatch } from "./already-saved";
import { sheet, type SheetStart } from "./sheet-bridge";

/**
 * The phone's save sheet (spec 2.1). The bookmark is already saved when it
 * appears, so its header says so. Picking categories or writing in the note
 * box is kept as the owner goes: Done, Back or swiping it away all keep the
 * bookmark with what was picked; only × takes the save back (SAVE-3, SAVE-6).
 */
export function SaveSheet() {
  const [start] = useState<SheetStart | null>(() => sheet.start());
  // Already saved (SAVE-4): checked against the phone's copy of the saved links.
  const [saved] = useState(() => {
    const key = start ? shareKey(start.text ?? "", start.subject ?? "") : null;
    if (!key) return null;
    // Saved on Shoebox, or shared earlier and still waiting on this phone to upload.
    return sheet.lookup(key) ?? waitingMatch(key, sheet.waiting());
  });
  const [extra, setExtra] = useState<PickerCategory[]>([]);
  // The categories it's already in start ticked; a repeat save never removes them.
  const [picked, setPicked] = useState<string[]>(() => saved?.categories ?? []);
  const [note, setNote] = useState("");
  const [moreNote, setMoreNote] = useState(false);

  const [page] = useState(() => start && sharedPage(start.text ?? "", start.subject ?? ""));
  const guesses = useDeviceGuesses({
    page,
    copy: start,
    ask: start?.connected ? sheet.guesses : null,
    offline: start?.online === false,
  });

  useEffect(() => {
    sheet.update({
      categoryIds: picked,
      note,
      ...(saved ? { already: true, savedOn: todayText() } : {}),
    });
  }, [picked, note, saved]);

  if (!start) return null;
  const categories: PickerCategory[] = [
    ...start.categories.map((c) => ({ ...c, icon: iconByName(c.icon) })),
    ...extra,
  ];

  async function create(name: string, parentId: string | null) {
    const made = await sheet.create(name, parentId);
    if ("id" in made) {
      setExtra((e) => [
        ...e,
        { id: made.id, name: name.trim(), parent_id: parentId, icon: iconByName("") },
      ]);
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
            {saved?.id ? (
              // Opens the bookmark in Shoebox, to read it or see its whole Save history.
              <button
                type="button"
                onClick={() => sheet.open(saved.id)}
                className="type-small flex min-h-tap items-center gap-space-1 self-start text-left font-medium text-ink-2 underline-offset-2 hover:underline"
              >
                <span role="status">{bannerText(saved)}</span>
                <Icon icon={ChevronRight} aria-hidden />
                <span className="sr-only">Open it</span>
              </button>
            ) : saved ? (
              <p role="status" className="type-small font-medium text-ink-2">
                {bannerText(saved)} · waiting to upload
              </p>
            ) : null}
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

        {saved?.note.trim() && (
          <section className="flex flex-col gap-space-1">
            <h2 className="type-label text-ink-3">Your note</h2>
            <p
              className={cn(
                "type-small whitespace-pre-line text-ink-2",
                !moreNote && "line-clamp-3",
              )}
            >
              {saved.note.trim()}
            </p>
            {!moreNote && longNote(saved.note) && (
              <button
                type="button"
                className="type-small self-start text-ink-3 underline"
                onClick={() => setMoreNote(true)}
              >
                more
              </button>
            )}
          </section>
        )}

        <div className="-mb-space-2 flex min-h-0 flex-col gap-space-2 overflow-y-auto pb-space-2">
          <h2 className="type-label text-ink-3">Categories</h2>
          <CategoryPicker
            categories={categories}
            picked={picked}
            onPickedChange={setPicked}
            {...guesses}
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

/** More than the 3 lines the sheet shows at first (spec 2.1), counting long lines as several. */
function longNote(note: string): boolean {
  const text = note.trim();
  return text.split("\n").length > 3 || text.length > 160;
}
