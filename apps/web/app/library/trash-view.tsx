"use client";

import { ArrowLeft, Ellipsis, Folder, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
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
import { useInstant, type Result } from "./instant";
import { useTrash, type Leaving } from "./trash-now";
import { useUndo } from "./undo";

/** One stay in Trash: the item and when it went there. */
const rowKey = (t: TrashItem) => `${t.id} ${t.deletedAt}`;

/** A row leaves or comes back; null when only `useTrash` changes. */
type RowChange = { hide: string } | { put: TrashItem } | null;

/** `saving`: just put back by Undo, so the server is still giving it a new `deletedAt`. */
type Row = TrashItem & { saving?: boolean };

function applyRowChange(items: Row[], change: RowChange): Row[] {
  if (!change) return items;
  if ("hide" in change) return items.filter((t) => t.id !== change.hide);
  if (items.some((t) => t.id === change.put.id)) return items;
  return [...items, { ...change.put, saving: true }].sort((a, b) =>
    b.deletedAt.localeCompare(a.deletedAt),
  );
}

/**
 * The Trash screen (spec 4.5, design-decisions.md "Trash and first run"):
 * deleted bookmarks and categories, newest first. Each row has Restore; Delete
 * forever sits in the row's ⋯ menu and shows an Undo notice first: the item
 * is only removed once the notice has gone. Empty Trash asks first, then
 * works the same way, with its own Undo notice. Nothing leaves Trash on its own.
 * Both delete only what was on this screen: something that reaches Trash while
 * the notice shows, or comes back to it, stays (Issue 175).
 */
export function TrashView({ items: fromServer }: { items: TrashItem[] }) {
  const say = useUndo();
  // Restore takes a row out at once; the server confirms behind it.
  const [items, act] = useInstant<Row[], RowChange>(fromServer, applyRowChange);
  const { pending } = useFrame();
  // Rows hidden while their Delete forever can still be undone, or is being saved,
  // by id and time: an item trashed again since then is a new row, and shows.
  const { count, gone, saving, setLeaving } = useTrash();
  const [asking, setAsking] = useState(false);
  // True from the question until its first answer, so a double-click can't empty twice.
  const asked = useRef(false);
  const shown = items.filter((t) => !gone.includes(rowKey(t)));

  function restore(t: TrashItem) {
    act({
      change: { hide: t.id },
      run: () => (t.kind === "bookmark" ? restoreBookmark(t.id) : restoreCategory(t.id)),
      text:
        t.kind === "category" && t.subcategories
          ? `Restored “${t.title}” and its subcategories`
          : `Restored “${t.title}”`,
      trash: { by: -1 },
      undo: {
        change: { put: t },
        run: () => (t.kind === "bookmark" ? trashBookmark(t.id) : trashCategory(t.id)),
        trash: { by: 1 },
      },
    });
  }

  // The rows go at once, but the server deletes only when the notice has gone
  // without Undo. From then on it is an action like any other: a refusal
  // brings the rows back and says why.
  function deleteAfterNotice(text: string, leaving: Leaving, run: () => Promise<Result>) {
    const keep = () => setLeaving((now) => (now === leaving ? null : now));
    setLeaving(leaving);
    say({
      text,
      back: async () => {
        keep();
        return { ok: true };
      },
      commit: async () => {
        keep();
        act({ change: null, run, trash: leaving });
        return { ok: true };
      },
    });
  }

  function deleteForever(t: TrashItem) {
    deleteAfterNotice("Deleted forever", { gone: [rowKey(t)], items: 1 }, () =>
      t.kind === "bookmark"
        ? deleteBookmarkForever(t.id, t.deletedAt)
        : deleteCategoryForever(t.id, t.deletedAt),
    );
  }

  // Asked once, then the same as Delete forever.
  function empty() {
    // The box can still be pressed while it closes. A second notice would
    // replace the first, which deletes at once.
    if (!asked.current) return;
    asked.current = false;
    // The newest time on the screen, as the database wrote it (all in UTC, so
    // they compare as text). Not this device's clock, and not a Date, which
    // would drop the last digits.
    const upTo = shown.reduce((max, t) => (t.deletedAt > max ? t.deletedAt : max), "");
    setAsking(false);
    deleteAfterNotice(
      "Trash emptied",
      { gone: shown.map(rowKey), items: Math.max(count, shown.length) },
      () => emptyTrash(upTo),
    );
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
          <DangerButton
            size="sm"
            // A Restore that is still saving may yet be refused: its item would
            // then be emptied too, though it wasn't on the screen.
            disabled={saving}
            onClick={() => {
              asked.current = true;
              setAsking(true);
            }}
          >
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
                <Button size="sm" variant="outline" onClick={() => restore(t)}>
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
                    <DropdownMenuItem
                      variant="destructive"
                      // Only a row the server has confirmed can be deleted for good.
                      disabled={t.saving}
                      onSelect={() => deleteForever(t)}
                    >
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
