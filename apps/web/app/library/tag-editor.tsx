"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Tag } from "@shoebox/ui/shoebox/tag";
import { useFrame } from "./frame";
import { addTag, removeTag, restoreTag } from "./tag-actions";
import type { LibraryBookmark, TagRef } from "./types";
import { useUndo } from "./undo";

/** How many existing tags are offered while typing. */
const SUGGESTIONS = 6;

/**
 * A bookmark's tags on the Details tab (spec 4.3): tap a tag to see
 * everything with it, × takes it off (with Undo), and "Add tag" offers
 * existing tags as you type, or makes a new one.
 */
export function TagEditor({ bookmark: b }: { bookmark: LibraryBookmark }) {
  const router = useRouter();
  const say = useUndo();
  const { tags: all } = useFrame();
  // Changes show at once; the server's list replaces them when it arrives.
  const [shown, setShown] = useState<TagRef[]>(b.tags);
  const [from, setFrom] = useState(b.tags);
  if (from !== b.tags) {
    setFrom(b.tags);
    setShown(b.tags);
  }
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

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

  async function add(name: string) {
    setProblem(null);
    const done = await addTag(b.id, name);
    if (!done.ok) return setProblem(done.error);
    setShown((now) => (now.some((t) => t.id === done.tag.id) ? now : [...now, done.tag]));
    setTyped("");
  }

  async function remove(t: TagRef) {
    setShown((now) => now.filter((x) => x.id !== t.id));
    const done = await removeTag(b.id, t.id);
    if (!done.ok) {
      setShown((now) => [...now, t]);
      return say({ text: done.error });
    }
    say({ text: `Removed #${t.name}`, back: () => restoreTag(b.id, t) });
  }

  return (
    <div className="flex flex-col gap-space-2">
      <ul aria-label="Tags" className="flex flex-wrap items-center gap-space-2">
        {shown.map((t) => (
          <li key={t.id}>
            <Tag
              name={t.name}
              ai={t.ai}
              onOpen={() => router.push(`/t/${t.id}`)}
              openLabel={`Show everything tagged ${t.name}`}
              onRemove={() => void remove(t)}
            />
          </li>
        ))}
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
