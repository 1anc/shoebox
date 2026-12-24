"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useRef, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Tag } from "@shoebox/ui/shoebox/tag";
import { useFrame } from "./frame";
import { LoadedAt } from "./instant";
import { outbox, send } from "./outbox-browser";
import { TagMenu } from "./tag-manager";
import type { LibraryBookmark, TagRef } from "./types";
import type { Done, Edit } from "./tag-manager";
import { useUndo } from "./undo";

/** How many existing tags are offered while typing. */
const SUGGESTIONS = 6;
/** Never what the server sent, so its list is taken over again. */
const STALE: TagRef[] = [];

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
  // Changes show at once; the server's list replaces them when it arrives.
  const [shown, setShown] = useState<TagRef[]>(b.tags);
  const [from, setFrom] = useState(b.tags);
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // Tags still being saved: tapping or × waits until the save is done.
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const mark = (id: string, on: boolean) =>
    setSaving((now) => {
      const next = new Set(now);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  // Changes still waiting for the server (remove, Undo, rename, merge). While
  // any is, the server's list waits too, so it can't undo what's on screen.
  const [held, setHeld] = useState(0);
  // Closing or reloading the page while a change is still being saved would
  // lose it, so the browser asks first. Moving around inside the app is fine.
  const busy = saving.size > 0 || held > 0;
  useEffect(() => {
    if (!busy) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [busy]);
  const show = (id: string) =>
    onShowTag ? onShowTag(id) : router.push(`/?tag=${encodeURIComponent(id)}`);
  // A tag tapped while it was still being saved: shown once it has its real id.
  const openWhenSaved = useRef<string | null>(null);
  useEffect(() => {
    const name = openWhenSaved.current;
    if (!name) return;
    const t = shown.find(
      (x) => x.name.toLowerCase() === name && !saving.has(x.id) && !x.id.startsWith("new:"),
    );
    if (!t) return;
    openWhenSaved.current = null;
    show(t.id);
    // show() is a fresh function each time; the tags are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, saving]);
  const now = useRef(shown);
  useEffect(() => {
    now.current = shown;
  }, [shown]);
  const edit: Edit = async (next, work) => {
    const before = now.current;
    setShown(next(before));
    setHeld((n) => n + 1);
    const done = await work();
    setHeld((n) => n - 1);
    // Back to what the server has, not to `before`: that can be minutes old.
    if (!done.ok) setFrom(STALE);
    setNeeds(outbox.savedAt);
    return done;
  };
  // Nor may a list that was loaded before the latest change was made.
  const loadedAt = useContext(LoadedAt);
  const [needs, setNeeds] = useState(0);
  if (from !== b.tags && held === 0 && loadedAt >= needs) {
    setFrom(b.tags);
    // Tags still being saved stay on screen after the server's list.
    setShown([
      ...b.tags,
      ...shown.filter(
        (t) =>
          saving.has(t.id) &&
          !b.tags.some((x) => x.id === t.id || x.name.toLowerCase() === t.name.toLowerCase()),
      ),
    ]);
  }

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
    setShown((now) => [...now, guess]);
    setTyped("");
    mark(guess.id, true);
    const done = await send(`Tag “${b.title}” #${name}`, "addTag", b.id, name);
    setNeeds(outbox.savedAt);
    mark(guess.id, false);
    if (!done.ok) {
      setShown((now) => now.filter((t) => t.id !== guess.id));
      return setProblem(done.error);
    }
    setShown((now) =>
      now.some((t) => t.id === done.tag.id && t !== guess)
        ? now.filter((t) => t !== guess)
        : now.map((t) => (t === guess ? done.tag : t)),
    );
  }

  // The tag goes and the Undo notice shows at once; Undo puts it back at once
  // too (the owner found waiting for either slow, 2026-12-21).
  function remove(t: TagRef) {
    const before = shown;
    say({
      text: `Removed #${t.name}`,
      back: () =>
        edit(
          () => before,
          () => send(`Put #${t.name} back on “${b.title}”`, "restoreTag", b.id, t),
        ),
    });
    void edit(
      (list) => list.filter((x) => x.id !== t.id),
      () => send(`Take #${t.name} off “${b.title}”`, "removeTag", b.id, t),
    ).then((done: Done) => {
      if (!done.ok) say({ text: done.error });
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
                if (saving.has(t.id) || t.id.startsWith("new:"))
                  return void (openWhenSaved.current = t.name.toLowerCase());
                show(t.id);
              }}
              openLabel={`Show everything tagged ${t.name}`}
              onRemove={() => {
                if (!saving.has(t.id)) void remove(t);
              }}
            />
          );
          // A tag still being saved has nothing to manage yet.
          const known = saving.has(t.id) ? undefined : all.find((x) => x.id === t.id);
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
