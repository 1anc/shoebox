"use client";

import {
  Archive,
  ArchiveRestore,
  ExternalLink,
  MoreHorizontal,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import {
  UnderlineTabs,
  UnderlineTabsContent,
  UnderlineTabsList,
  UnderlineTabsTrigger,
} from "@shoebox/ui/shoebox/underline-tabs";
import { restoreBookmark, setArchived, setFavorite, trashBookmark } from "./bookmark-actions";
import { DetailsTab } from "./details-tab";
import { PageTab } from "./page-tab";
import { ReaderTab } from "./reader-tab";
import { SavedCopyTab } from "./saved-copy-tab";
import type { LibraryBookmark, LibraryCategory } from "./types";
import { useUndo } from "./undo";
import { VIEWS, type View } from "./use-open-address";
import { useSwipePanes } from "./use-swipe-panes";

/** One tab's pane: as wide as the row, snapping into place. Swiping moves between them in VIEWS order (spec 6.1). */
const PANE = "flex min-h-0 w-full flex-none snap-start snap-always flex-col";

type BookmarkPanelProps = {
  bookmark: LibraryBookmark;
  categories: LibraryCategory[];
  /** The open tab. It lives in the page address, so a reload keeps it (Issue #86). */
  tab: View;
  onTabChange: (tab: View) => void;
  onClose: () => void;
};

/**
 * The bookmark page in the right panel (spec 6.1). The × sits at the left end
 * of the top bar, away from Star and ⋯ (design-decisions.md). Tabs: Page,
 * Reader, Saved copy and Details (spec 6.1). On the
 * phone it covers the list but not the tab bar (prototype). A text
 * note has no page, so it shows Details only. A bookmark opens on Page; the
 * open tab is kept by the parent, in the address, so a reload keeps it. Opens are counted
 * where the owner opens a bookmark (app-shell.tsx), not here.
 *
 * Star marks a favorite. ⋯ holds Archive (or Unarchive) and Move to Trash,
 * each with an Undo notice (spec 4.5). Once archived or in Trash, the
 * bookmark leaves the list, and the panel closes with it.
 */
export function BookmarkPanel({
  bookmark: b,
  categories,
  tab,
  onTabChange: setTab,
  onClose,
}: BookmarkPanelProps) {
  const isNote = b.type === "note";
  const { setRow, near } = useSwipePanes(VIEWS, tab, setTab);
  const say = useUndo();
  // The star changes at once; the server's answer follows (spec 1: feedback in 100 ms).
  const [favorite, setFavoriteShown] = useState(!!b.favorite);

  async function star() {
    const to = !favorite;
    setFavoriteShown(to);
    const done = await setFavorite(b.id, to);
    if (!done.ok) {
      setFavoriteShown(!to);
      say({ text: done.error });
    }
  }

  async function archive(to: boolean) {
    const done = await setArchived(b.id, to);
    if (!done.ok) return say({ text: done.error });
    say({
      text: to ? "Archived" : "Back in the Library",
      back: () => setArchived(b.id, !to),
    });
  }

  async function trash() {
    const done = await trashBookmark(b.id);
    if (!done.ok) return say({ text: done.error });
    say({ text: "Moved to Trash", back: () => restoreBookmark(b.id) });
  }

  return (
    <section
      aria-label="Bookmark"
      className="fixed inset-x-0 top-0 bottom-tabbar z-(--z-sheet) flex flex-col bg-surface lg:static lg:z-auto lg:h-dvh lg:border-l"
    >
      <div className="flex h-bar flex-none items-center gap-space-1 px-space-2">
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
          <X />
        </Button>
        <div className="ml-auto flex items-center gap-space-1">
          {b.url ? (
            <Button variant="ghost" size="icon" asChild>
              <a href={b.url} target="_blank" rel="noreferrer" aria-label="Open original">
                <ExternalLink />
              </a>
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Favorite"
            aria-pressed={favorite}
            onClick={() => void star()}
          >
            <Star className={favorite ? "fill-current" : undefined} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {b.archived ? (
                <DropdownMenuItem onSelect={() => void archive(false)}>
                  <ArchiveRestore />
                  Unarchive
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={() => void archive(true)}>
                  <Archive />
                  Archive
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => void trash()}>
                <Trash2 />
                Move to Trash
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {isNote ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <DetailsTab bookmark={b} categories={categories} />
        </div>
      ) : (
        <UnderlineTabs
          value={tab}
          onValueChange={(v) => setTab(v as View)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <UnderlineTabsList aria-label="Bookmark views" className="flex-none px-space-2">
            <UnderlineTabsTrigger value="page">Page</UnderlineTabsTrigger>
            <UnderlineTabsTrigger value="reader">Reader</UnderlineTabsTrigger>
            <UnderlineTabsTrigger value="copy">Saved copy</UnderlineTabsTrigger>
            <UnderlineTabsTrigger value="details" className="relative">
              Details
              {b.note ? (
                <span
                  aria-label="has a note"
                  className="absolute top-space-2 right-1 size-1.5 rounded-full bg-primary"
                />
              ) : null}
            </UnderlineTabsTrigger>
          </UnderlineTabsList>
          <div
            ref={setRow}
            className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] lg:overflow-x-hidden"
          >
            <UnderlineTabsContent forceMount value="page" inert={tab !== "page"} className={PANE}>
              {near("page") ? <PageTab bookmark={b} onShowCopy={() => setTab("copy")} /> : null}
            </UnderlineTabsContent>
            <UnderlineTabsContent
              forceMount
              value="reader"
              inert={tab !== "reader"}
              className={PANE}
            >
              {near("reader") ? <ReaderTab bookmark={b} /> : null}
            </UnderlineTabsContent>
            <UnderlineTabsContent forceMount value="copy" inert={tab !== "copy"} className={PANE}>
              {near("copy") ? <SavedCopyTab bookmark={b} /> : null}
            </UnderlineTabsContent>
            <UnderlineTabsContent
              forceMount
              value="details"
              inert={tab !== "details"}
              className={`${PANE} overflow-y-auto`}
            >
              {near("details") ? <DetailsTab bookmark={b} categories={categories} /> : null}
            </UnderlineTabsContent>
          </div>
        </UnderlineTabs>
      )}
    </section>
  );
}
