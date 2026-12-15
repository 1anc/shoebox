"use client";

import { Combine, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import { Input } from "@shoebox/ui/components/input";
import { useFrame } from "./frame";
import { deleteTag, mergeTags, renameTag, unmergeTags } from "./tag-actions";
import type { LibraryTag } from "./types";
import { useUndo } from "./undo";

type Action = "rename" | "merge";

/**
 * The ⋯ button on an open tag (spec 4.3): Rename…, Merge into… and Remove
 * tag, each with an Undo notice. Merging keeps the old name as an alias, so
 * typing it later finds the merged tag.
 */
export function TagMoreButton({ tag }: { tag: LibraryTag }) {
  const router = useRouter();
  const say = useUndo();
  const { tags } = useFrame();
  const [action, setAction] = useState<Action | null>(null);
  const [name, setName] = useState(tag.name);
  const [find, setFind] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function start(a: Action) {
    setAction(a);
    setName(tag.name);
    setFind("");
    setProblem(null);
    setBusy(false);
  }

  async function run(work: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setBusy(true);
    const done = await work();
    setBusy(false);
    if (!done.ok) {
      setProblem(done.error);
      return false;
    }
    setAction(null);
    return true;
  }

  async function rename() {
    const to = name.trim().replace(/^#+/, "");
    if (!(await run(() => renameTag(tag.id, to)))) return;
    say({ text: `Renamed to #${to}`, back: () => renameTag(tag.id, tag.name) });
  }

  async function merge(into: LibraryTag) {
    if (!(await run(() => mergeTags(tag.id, into.id)))) return;
    router.push(`/t/${into.id}`);
    say({
      text: `Merged #${tag.name} into #${into.name}`,
      back: async () => {
        const done = await unmergeTags(tag.id, into.id);
        if (done.ok) router.push(`/t/${tag.id}`);
        return done;
      },
    });
  }

  async function remove() {
    const done = await deleteTag(tag.id);
    if (!done.ok) return say({ text: done.error });
    router.push("/");
    say({
      text: `Removed #${tag.name} from ${tag.count === 1 ? "1 bookmark" : `${tag.count} bookmarks`}`,
      back: async () => {
        const back = await deleteTag(tag.id, false);
        if (back.ok) router.push(`/t/${tag.id}`);
        return back;
      },
    });
  }

  const q = find.trim().replace(/^#+/, "").toLowerCase();
  const targets = tags.filter((t) => t.id !== tag.id && (!q || t.name.toLowerCase().includes(q)));

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`More for #${tag.name}`}>
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => start("rename")}>
            <Pencil />
            Rename…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => start("merge")}>
            <Combine />
            Merge into…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
            <Trash2 />
            Remove tag
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={action === "rename"} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
            className="flex flex-col gap-space-4"
          >
            <DialogHeader>
              <DialogTitle>Rename tag</DialogTitle>
              <DialogDescription>
                Every bookmark with #{tag.name} gets the new name.
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              aria-label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {problem ? (
              <p role="alert" className="type-small text-danger">
                {problem}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setAction(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={action === "merge"} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Merge #{tag.name} into…</DialogTitle>
            <DialogDescription>
              Its bookmarks get the tag you pick, and #{tag.name} stays as another name for it.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Find a tag"
            placeholder="Find a tag"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          {problem ? (
            <p role="alert" className="type-small text-danger">
              {problem}
            </p>
          ) : null}
          <ul aria-label="Tags to merge into" className="flex max-h-72 flex-col overflow-y-auto">
            {targets.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void merge(t)}
                  className="type-control flex min-h-control-sm w-full items-center gap-space-2 rounded-sm px-space-2 text-left hover:bg-surface-sunken focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1 truncate">#{t.name}</span>
                  <span className="type-meta numbers-tabular text-ink-3">{t.count}</span>
                </button>
              </li>
            ))}
            {!targets.length ? (
              <li className="type-small px-space-2 text-ink-3">No other tag matches.</li>
            ) : null}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
