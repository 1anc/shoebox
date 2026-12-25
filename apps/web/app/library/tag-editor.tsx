"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useRef, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Tag } from "@shoebox/ui/shoebox/tag";
import { useFrame } from "./frame";
import { go, LoadedAt, useAhead } from "./instant";
import { send } from "./outbox-browser";
import { TagMenu } from "./tag-manager";
import type { LibraryBookmark, TagRef } from "./types";
import type { Edit } from "./tag-manager";
import { useTell, useUndo } from "./undo";

/** How many existing tags are offered while typing. */
const SUGGESTIONS = 6;
/** `saving`: just added, so it has nothing to open or manage yet. */
type Shown = TagRef & { saving?: true };
const change = (tags: Shown[], next: (tags: Shown[]) => Shown[]) => next(tags);

/**
 * A bookmark's tags on the Details tab (spec 4.3): tapping a tag shows the
 * Library filtered by it (spec 5.2), × takes a tag off (with Undo),
 * right-click or long-press manages it everywhere, and "Add tag"
 * offers existing tags as you type, or makes a new one.
 */
export function TagEditor({
  bookmark: b,
  onShowTag,
}: {
  bookmark: LibraryBookmark;
  onShowTag?: (id: string) => void;
}) {
  const router = useRouter();
  const say = useUndo();
  const { tags: all } = useFrame();
  const tell = useTell();
  // Changes show at once, and stay until the server's list has them, also when
  // the bookmark is closed and opened again meanwhile (architecture pattern 14).
  const where = { name: `tags ${b.id}` };
  const { shown, saving: busy } = useAhead(where, b.tags as Shown[], useContext(LoadedAt), change);
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const show = (id: string) =>
    onShowTag ? onShowTag(id) : router.push(`/?tag=${encodeURIComponent(id)}`);
  // A tag tapped while it was still being saved: shown once it has its real id.
  const openWhenSaved = useRef<string | null>(null);
  useEffect(() => {
    const name = openWhenSaved.current;
    if (!name) return;
    const t = shown.find(
      (x) => x.name.toLowerCase() === name && !x.saving && !x.id.startsWith("new:"),
    );
    if (!t) return;
    openWhenSaved.current = null;
    show(t.id);
    // show() is a fresh function each time; the tags are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  const edit: Edit = (next, work, undoes) => go(where, next, work, undoes);

  const q = typed.trim().replace(/^#+/, "").toLowerCase();
  const offered = all
    .filter((t) => !shown.some((s) => s.id === t.id))
    .filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.aliases.some((a) => a.toLowerCase().includes(q)),
    )
    .sort((x, y) => (q ? 0 : y.count - x.count))
    .slice(0, SUGGESTIONS);
  // A name or old name (after a merge) that already exists isn't offered as new.
  const exact = all.some(
    (t) => t.name.toLowerCase() === q || t.aliases.some((x) => x.toLowerCase() === q),
  );

  // The tag shows at once and the box clears for the next one; the save runs
  // in the background (the owner found waiting for it slow, 2026-12-19). If the
  // save fails, the tag is taken off again and the problem shows.
  async function add(typedName: string) {
    setProblem(null);
    const name = typedName.trim().replace(/^#+/, "").trim();
    if (!name) return;
    if (name.length > 50) return setProblem("Tag names can be at most 50 characters.");
    const key = name.toLowerCase();
    const known = all.find(
      (t) => t.name.toLowerCase() === key || t.aliases.some((x) => x.toLowerCase() === key),
    );
    const guess: TagRef = known
      ? { id: known.id, name: known.name }
      : { id: `adding-${key}`, name };
    if (shown.some((t) => t.id === guess.id || t.name.toLowerCase() === key)) {
      setTyped("");
      return;
    }
    setTyped("");
    const done = await edit(
      (now) => (now.some((t) => t.id === guess.id) ? now : [...now, { ...guess, saving: true }]),
      () => send(`Tag “${b.title}” #${name}`, "addTag", b.id, name),
    );
    if (!done.ok) tell(done.error, setProblem);
  }

  // The tag goes and the Undo notice shows at once; Undo puts it back at once
  // too (the owner found waiting for either slow, 2026-12-21).
  function remove(t: Shown) {
    const at = shown.indexOf(t);
    const sent = edit(
      (list) => list.filter((x) => x.id !== t.id),
      () => send(`Take #${t.name} off “${b.title}”`, "removeTag", b.id, t),
    );
    say({
      text: `Removed #${t.name}`,
      back: () =>
        edit(
          (list) =>
            list.some((x) => x.id === t.id) ? list : [...list.slice(0, at), t, ...list.slice(at)],
          () => send(`Put #${t.name} back on “${b.title}”`, "restoreTag", b.id, t),
          sent,
        ),
    });
    void sent.then((done) => {
      if (!done.ok) say({ text: done.error, problem: true });
    });
  }

  return (
    <div className="flex flex-col gap-space-2">
      <ul
        aria-label="Tags"
        aria-busy={busy || undefined}
        className="flex flex-wrap items-center gap-space-2"
      >
        {shown.map((t) => {
          const pill = (
            <Tag
              name={t.name}
              ai={t.ai}
              onOpen={() => {
                // A tag still being saved has no id to filter by yet: the tap
                // waits for the save, then shows the list (no dead tap).
                if (t.saving || t.id.startsWith("new:"))
                  return void (openWhenSaved.current = t.name.toLowerCase());
                show(t.id);
              }}
              openLabel={`Show everything tagged ${t.name}`}
              onRemove={() => {
                if (!t.saving) void remove(t);
              }}
            />
          );
          // A tag still being saved has nothing to manage yet.
          const known = t.saving ? undefined : all.find((x) => x.id === t.id);
          return (
            <li key={t.id}>
              {known ? (
                <TagMenu tag={known} edit={edit}>
                  {pill}
                </TagMenu>
              ) : (
                pill
              )}
            </li>
          );
        })}
        {!adding ? (
          <li>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAdding(true);
                setProblem(null);
              }}
            >
              <Plus />
              Add tag
            </Button>
          </li>
        ) : null}
      </ul>
      {adding ? (
        <div className="flex flex-col gap-space-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (q) void add(typed);
            }}
          >
            <input
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setAdding(false);
                  setTyped("");
                }
              }}
              onBlur={(e) => {
                // Leaving the box (not for one of the offered tags) closes it.
                if (!e.relatedTarget?.closest("[data-tag-offers]") && !typed.trim())
                  setAdding(false);
              }}
              placeholder="Type a tag, then Enter"
              aria-label="Add a tag"
              aria-describedby={problem ? "tag-problem" : undefined}
              className="type-body h-control-sm w-full rounded-md border border-input bg-field px-space-2 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </form>
          {problem ? (
            <p id="tag-problem" role="alert" className="type-small text-danger">
              {problem}
            </p>
          ) : null}
          <ul aria-label="Offered tags" data-tag-offers className="flex flex-wrap gap-space-2">
            {offered.map((t) => (
              <li key={t.id}>
                <Button variant="outline" size="sm" onClick={() => void add(t.name)}>
                  #{t.name}
                </Button>
              </li>
            ))}
            {q && !exact ? (
              <li>
                <Button variant="outline" size="sm" onClick={() => void add(typed)}>
                  <Plus />
                  New tag “{typed.trim().replace(/^#+/, "")}”
                </Button>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
