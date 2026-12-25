"use client";

import { Combine, Pencil, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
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
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@shoebox/ui/components/context-menu";
import { Input } from "@shoebox/ui/components/input";
import { useFrame } from "./frame";
import { send } from "./outbox-browser";
import type { LibraryTag, TagRef } from "./types";
import { useUndo } from "./undo";

type Action = "rename" | "merge";

export type Done = { ok: true } | { ok: false; error: string };

/**
 * Changes the bookmark's tags on screen at once (`next`), then runs the save;
 * if the save fails, the screen goes back. Given by the tag editor.
 */
export type Edit = (
  next: (tags: TagRef[]) => TagRef[],
  work: () => Promise<Done>,
  /** What `edit` answered for the change this one is the Undo of. */
  undoes?: Promise<Done>,
) => Promise<Done>;

/** Each tag once: after a merge the bookmark may already have the target. */
const once = (tags: TagRef[]) => tags.filter((t, i) => tags.findIndex((x) => x.id === t.id) === i);

/**
 * Managing a tag (spec 4.3): right-click a tag pill on the computer, or
 * long-press it on the phone, for Rename…, Merge into… and Remove tag, each
 * with an Undo notice. There is no separate tag page (the owner, 2026-12-19).
 * Merging keeps the old name as an alias, so typing it later finds the
 * merged tag.
 */
export function TagMenu({
  tag,
  edit,
  children,
}: {
  tag: LibraryTag;
  edit: Edit;
  children: ReactNode;
}) {
  const say = useUndo();
  const { tags } = useFrame();
  const [action, setAction] = useState<Action | null>(null);
  const [name, setName] = useState(tag.name);
  const [find, setFind] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function start(a: Action) {
    setAction(a);
    setName(tag.name);
    setFind("");
    setProblem(null);
  }

  // Every change shows at once, with its Undo notice; the save runs in the
  // background, and a failed save puts the screen back with the reason (the
  // owner found waiting for the notice slow, 2026-12-21).
  const tell = (done: Done) => {
    if (!done.ok) say({ text: done.error, problem: true });
  };
  const named = (id: string, to: string) => (list: TagRef[]) =>
    list.map((t) => (t.id === id ? { ...t, name: to } : t));

  function rename() {
    const to = name.trim().replace(/^#+/, "").trim();
    if (!to) return setProblem("Type a name.");
    if (to.length > 50) return setProblem("Tag names can be at most 50 characters.");
    const taken = tags.find((t) => t.id !== tag.id && t.name.toLowerCase() === to.toLowerCase());
    if (taken)
      return setProblem(`There's already a tag called “${to}”. Use Merge into… to make them one.`);
    setAction(null);
    if (to === tag.name) return;
    const sent = edit(named(tag.id, to), () =>
      send(`Rename #${tag.name} to #${to}`, "renameTag", tag.id, to),
    );
    void sent.then(tell);
    say({
      text: `Renamed to #${to}`,
      back: () =>
        edit(
          named(tag.id, tag.name),
          () => send(`Rename #${to} back to #${tag.name}`, "renameTag", tag.id, tag.name),
          sent,
        ),
    });
  }

  function merge(into: LibraryTag) {
    setAction(null);
    let before: TagRef[] = [];
    const sent = edit(
      (list) => {
        before = list;
        return once(list.map((t) => (t.id === tag.id ? { id: into.id, name: into.name } : t)));
      },
      () => send(`Merge #${tag.name} into #${into.name}`, "mergeTags", tag.id, into.id),
    );
    void sent.then(tell);
    say({
      text: `Merged #${tag.name} into #${into.name}`,
      back: () =>
        edit(
          () => before,
          () =>
            send(`Undo merging #${tag.name} into #${into.name}`, "unmergeTags", tag.id, into.id),
          sent,
        ),
    });
  }

  function remove() {
    let before: TagRef[] = [];
    const sent = edit(
      (list) => {
        before = list;
        return list.filter((t) => t.id !== tag.id);
      },
      () => send(`Remove the tag #${tag.name}`, "deleteTag", tag.id),
    );
    void sent.then(tell);
    say({
      text: `Removed #${tag.name} from ${tag.count === 1 ? "1 bookmark" : `${tag.count} bookmarks`}`,
      back: () =>
        edit(
          () => before,
          () => send(`Bring back the tag #${tag.name}`, "deleteTag", tag.id, false),
          sent,
        ),
    });
  }

  const q = find.trim().replace(/^#+/, "").toLowerCase();
  const targets = tags.filter((t) => t.id !== tag.id && (!q || t.name.toLowerCase().includes(q)));

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <span className="inline-flex" data-tag-menu={tag.name}>
            {children}
          </span>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={() => start("rename")}>
            <Pencil />
            Rename…
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => start("merge")}>
            <Combine />
            Merge into…
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onSelect={() => void remove()}>
            <Trash2 />
            Remove tag
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      <Dialog open={action === "rename"} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rename();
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
              <Button type="submit">Rename</Button>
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
                  onClick={() => merge(t)}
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
