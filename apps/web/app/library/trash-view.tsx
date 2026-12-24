"use client";

import { ArrowLeft, Ellipsis, Folder, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import { EmptyState } from "@shoebox/ui/empty-state";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { DangerButton, DangerDialogFooter } from "@shoebox/ui/shoebox/danger-button";
import { typeIcon } from "@shoebox/ui/shoebox/type-icon";
import { restoreBookmark, trashBookmark } from "./bookmark-actions";
import { restoreCategory, trashCategory } from "./category-actions";
import { categoryIcon } from "./category-icon";
import { useFrame } from "./frame";
import { timeAgo } from "./time-ago";
import { deleteBookmarkForever, deleteCategoryForever, emptyTrash } from "./trash-actions";
import type { TrashItem } from "./types";
import { useUndo } from "./undo";

/** One stay in Trash: the item and when it went there. */
const rowKey = (t: TrashItem) => `${t.id} ${t.deletedAt}`;

/**
 * The Trash screen (spec 4.5, design-decisions.md "Trash and first run"):
 * deleted bookmarks and categories, newest first. Each row has Restore; Delete
 * forever sits in the row's ⋯ menu and shows an Undo notice first: the item
 * is only removed once the notice has gone. Empty Trash asks first, then
 * works the same way, with its own Undo notice. Nothing leaves Trash on its own.
 * Both delete only what was on this screen: something that reaches Trash while
 * the notice shows, or comes back to it, stays (Issue 175).
 */
export function TrashView({ items }: { items: TrashItem[] }) {
  const say = useUndo();
  const { pending } = useFrame();
  // Rows hidden while their Delete forever can still be undone, by id and time:
  // an item trashed again since then is a new row, and shows.
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const shown = items.filter((t) => !leaving.has(rowKey(t)));

  const hide = (t: TrashItem, on: boolean) =>
    setLeaving((now) => {
      const next = new Set(now);
      if (on) next.add(rowKey(t));
      else next.delete(rowKey(t));
      return next;
    });

  async function restore(t: TrashItem) {
    const done = t.kind === "bookmark" ? await restoreBookmark(t.id) : await restoreCategory(t.id);
    if (!done.ok) return say({ text: done.error });
    say({
      text:
        t.kind === "category" && t.subcategories
          ? `Restored “${t.title}” and its subcategories`
          : `Restored “${t.title}”`,
      back: () => (t.kind === "bookmark" ? trashBookmark(t.id) : trashCategory(t.id)),
    });
  }

  function deleteForever(t: TrashItem) {
    hide(t, true);
    say({
      text: "Deleted forever",
      back: async () => {
        hide(t, false);
        return { ok: true };
      },
      commit: async () => {
        const done =
          t.kind === "bookmark"
            ? await deleteBookmarkForever(t.id, t.deletedAt)
            : await deleteCategoryForever(t.id, t.deletedAt);
        if (!done.ok) hide(t, false);
        return done;
      },
    });
  }

  // Asked once, then the same as Delete forever: the rows go at once and the
  // database is emptied only when the Undo notice goes without Undo.
  function empty() {
    const keys = shown.map(rowKey);
    // The newest time on the screen, as the database wrote it (all in UTC, so
    // they compare as text). Not this device's clock, and not a Date, which
    // would drop the last digits.
    const upTo = shown.reduce((max, t) => (t.deletedAt > max ? t.deletedAt : max), "");
    setAsking(false);
    setLeaving((now) => new Set([...now, ...keys]));
    say({
      text: "Trash emptied",
      back: async () => {
        setLeaving((now) => new Set([...now].filter((key) => !keys.includes(key))));
        return { ok: true };
      },
      commit: async () => {
        const done = await emptyTrash(upTo);
        if (!done.ok) setLeaving((now) => new Set([...now].filter((key) => !keys.includes(key))));
        return done;
      },
    });
  }

  return (
    <main
      aria-busy={pending || undefined}
      className={cn(
        "overflow-y-auto pb-space-12 transition-opacity lg:h-dvh",
        pending && "opacity-50 delay-100",
      )}
    >
      <header className="flex h-bar items-center gap-space-1 px-gutter">
        <Button variant="ghost" size="icon" asChild className="-ml-space-2 lg:hidden">
          <Link href="/" aria-label="Back to the Library">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="type-page min-w-0 flex-1 truncate">Trash</h1>
        {shown.length ? (
          <DangerButton size="sm" onClick={() => setAsking(true)}>
            Empty Trash
          </DangerButton>
        ) : null}
      </header>
      {shown.length ? (
        <>
          <p className="type-meta px-gutter pb-space-2 text-ink-3" aria-live="polite">
            {shown.length} {shown.length === 1 ? "item" : "items"}, newest first
          </p>
          <ul aria-label="In Trash">
            {shown.map((t) => (
              <li
                key={t.id}
                className="flex items-center gap-space-3 px-gutter py-space-3 [&+&]:shadow-[inset_0_var(--border-w)_0_var(--line)]"
              >
                <span
                  aria-hidden="true"
                  className="grid size-thumb flex-none place-items-center rounded-sm bg-cover-1 text-cover-ink"
                >
                  {t.kind === "bookmark" ? (
                    <Icon icon={typeIcon[t.type]} size="lg" />
                  ) : (
                    <Icon icon={categoryIcon(t.icon)} size="lg" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-space-1">
                  <span className="type-title line-clamp-2">{t.title}</span>
                  <span className="type-meta flex flex-wrap items-center gap-x-space-2 text-ink-3">
                    <span className="inline-flex items-center gap-1 text-ink-2">
                      {t.kind === "category" ? (
                        <>
                          <Icon icon={Folder} size="sm" />
                          Category
                          {t.subcategories
                            ? ` and ${t.subcategories} ${t.subcategories === 1 ? "subcategory" : "subcategories"}`
                            : ""}
                        </>
                      ) : (
                        <>
                          {t.type === "note" ? <Icon icon={typeIcon.note} size="sm" /> : null}
                          {t.type === "note" ? "Note" : t.site}
                        </>
                      )}
                    </span>
                    <span suppressHydrationWarning>deleted {timeAgo(t.deletedAt)}</span>
                  </span>
                </span>
                <Button size="sm" variant="outline" onClick={() => void restore(t)}>
                  <Undo2 />
                  Restore
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`More for ${t.title}`}>
                      <Ellipsis />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem variant="destructive" onSelect={() => deleteForever(t)}>
                      <Trash2 />
                      Delete forever
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          drawing="trash"
          title="Trash is empty"
          text="Deleted bookmarks wait here until you empty it."
        />
      )}

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete {shown.length} {shown.length === 1 ? "item" : "items"} forever?
            </DialogTitle>
            <DialogDescription>
              Everything in Trash is removed for good. You can still undo it for a few seconds
              afterwards.
            </DialogDescription>
          </DialogHeader>
          <DangerDialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <DangerButton final onClick={empty}>
              Empty Trash
            </DangerButton>
          </DangerDialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
