"use client";

import { Archive, ArrowLeft, FolderPlus, Plus, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { countFilters, noFilters, type Filters, type Sort } from "@shoebox/core/search/filters";
import { Button } from "@shoebox/ui/components/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@shoebox/ui/components/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import { EmptyState } from "@shoebox/ui/empty-state";
import { cn } from "@shoebox/ui/lib/utils";
import { bookmarkOpened } from "./actions";
import { applyBookmarkChange } from "./bookmark-changes";
import { BookmarkPanel } from "./bookmark-panel";
import { BookmarkRow } from "./bookmark-row";
import { LibrarySearch } from "./library-search";
import { NewDialog, type NewDraft } from "./new-dialog";
import { useUndo } from "./undo";
import { narrowOnScreen } from "./narrow-on-screen";
import { quickFilter } from "./quick-filter";
import { AddToCategoryDialog, SelectionBar } from "./selection";
import { CategoryMoreButton } from "./category-manager";
import { LibraryMoreButton } from "./library-more-menu";
import { rememberCategorySort } from "./filter-actions";
import { sortCookieName } from "./filter-counts";
import { FilterRow } from "./filter-row";
import { FiltersPanel } from "./filters-panel";
import { useFrame } from "./frame";
import { useInstant } from "./instant";
import { useLongPress } from "./use-long-press";
import type { Place } from "./load";
import { SortMenu } from "./sort-menu";
import { tabOf } from "./tab-bar";
import type { LibraryBookmark } from "./types";
import { useBackCloses } from "./use-back-closes";
import { usePanelOpen } from "./use-panel-open";
import { useListAddress } from "./use-list-address";
import { openFromAddress, useOpenAddress, useOpenFromAddress, type View } from "./use-open-address";
import { useRefreshWhileProcessing } from "./use-refresh-while-processing";
import { withJustSaved } from "./just-saved";

/** "favorite" or "archived" when that switch is the only filter on, else null. */
function onlySwitch(filters: Filters): "favorite" | "archived" | null {
  if (countFilters(filters) !== 1) return null;
  return filters.favorite ? "favorite" : filters.archived ? "archived" : null;
}

/**
 * The app's frame (spec 1b): sidebar on the left, the library in the middle,
 * the bookmark on the right. On a narrow screen the bookmark covers the list.
 */
/** How long a just-saved row is kept at most, waiting for the server's list. */
const JUST_SAVED_MS = 60_000;

export function AppShell({
  bookmarks: fromServer,
  place = null,
  query = "",
  filters: serverFilters = noFilters,
  sort: serverSort = "newest",
}: {
  bookmarks: LibraryBookmark[];
  /** The open category or the Inbox; null for the whole Library. */
  place?: { id: string; name: string } | null;
  query?: string;
  /** The filters and sort in the address (spec 5.2, 5.3). */
  filters?: Filters;
  sort?: Sort;
}) {
  const where: Place = !place
    ? { kind: "library" }
    : place.id === "inbox"
      ? { kind: "inbox" }
      : { kind: "category", id: place.id };
  const address = useListAddress({ filters: serverFilters, sort: serverSort, q: query });
  // Bookmarks just saved with "+ New", shown until the server's list has them (Issue #114).
  const [justSaved, setJustSaved] = useState<LibraryBookmark[]>([]);
  const belongs =
    (!place || place.id === "inbox") &&
    !query &&
    serverSort === "newest" &&
    countFilters(serverFilters) === 0;
  const listed = useMemo(
    () => withJustSaved(fromServer, justSaved, belongs),
    [fromServer, justSaved, belongs],
  );
  // Once the server's list has one, it is no longer needed (so a later Move to
  // Trash isn't undone by it). Adjusted while rendering, as React suggests.
  const stillWaiting = justSaved.filter((j) => !fromServer.some((b) => b.id === j.id));
  if (stillWaiting.length !== justSaved.length) setJustSaved(stillWaiting);
  // The list with the owner's latest actions shown at once (architecture pattern 14).
  const [bookmarks, act] = useInstant(listed, applyBookmarkChange);
  const filtering = countFilters(address.filters) > 0;
  // Favorites and Archive are the Library with one switch on (spec 4.5).
  const only = !place && !query ? onlySwitch(address.filters) : null;
  const [filtersOpen, setFiltersOpen] = useState(false);
  // What is in the search box right now. Until the server's results for it
  // arrive, the list narrows what is already on screen (quickFilter).
  const [typed, setTyped] = useState(query);
  const instant = typed.trim() !== query;
  // A filter switched on hides what it leaves out at once, before the server's
  // list for it arrives, which can wait behind earlier actions (Issue #126).
  const narrowed = narrowOnScreen(bookmarks, serverFilters, address.filters);
  const shown = instant ? quickFilter(narrowed, typed) : narrowed;
  const shownFor = instant ? typed.trim() : query;
  // A reload keeps the open bookmark and its tab: they are in the address (Issue #86).
  const fromAddress = useOpenFromAddress();
  const [activeId, setActiveId] = useState<string | null>(fromAddress.id);
  const [view, setView] = useState<View>(fromAddress.view);
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [restoring, setRestoring] = useState(fromAddress.id !== null);
  useEffect(() => {
    // The address had a bookmark open, so the panel was open when it was left.
    if (restoring) setPanelOpen(true);
  }, [restoring, setPanelOpen]);
  function closePanel() {
    setRestoring(false);
    setPanelOpen(false);
  }
  const [newOpen, setNewOpen] = useState(false);
  // A new key per opening gives "+ New" a fresh, empty box (Issue #69).
  const [newKey, setNewKey] = useState(0);
  // What was typed in a box closed before its save failed, to start the next one with.
  const [lostDraft, setLostDraft] = useState<NewDraft | null>(null);
  const [boxDraft, setBoxDraft] = useState<NewDraft | null>(null);
  const say = useUndo();
  function openNew() {
    setBoxDraft(lostDraft);
    setLostDraft(null);
    setNewKey((k) => k + 1);
    setNewOpen(true);
  }
  // The sidebar lives in the frame around this list (frame.tsx).
  const { categories, pending: going, newRequests, tabTaps, previous, callOff } = useFrame();
  const pending = going || address.pending;
  const openCategory = place ? categories.find((c) => c.id === place.id) : undefined;
  const inCategoriesTab = place !== null && tabOf(place.id) === "categories";
  // The sidebar's "+ New" was pressed: open the box here.
  const [seenRequests, setSeenRequests] = useState(newRequests);
  if (seenRequests !== newRequests) {
    setSeenRequests(newRequests);
    openNew();
  }
  // A phone tab was tapped: leave the bookmark screen for the list. When the
  // tab goes to another page, the bookmark is only out of sight until that page
  // arrives, so Back from there finds it again.
  const [seenTaps, setSeenTaps] = useState(tabTaps);
  const [tappedAway, setTappedAway] = useState(false);
  if (seenTaps !== tabTaps) {
    setSeenTaps(tabTaps);
    if (going) setTappedAway(true);
    else setActiveId(null);
  }
  if (tappedAway && !going) setTappedAway(false);
  const router = useRouter();
  const active = bookmarks.find((b) => b.id === activeId) ?? null;
  const isOpen = (panelOpen || restoring) && active !== null;
  const showPanel = isOpen && !tappedAway;
  const openId = isOpen && active ? active.id : null;
  const turn = useBackCloses(
    openId,
    () => {
      setActiveId(null);
      // Back also calls off a page that was still on its way.
      callOff();
    },
    () => {
      // Back or Forward landed on this list: show the bookmark its address names.
      const named = openFromAddress(new URLSearchParams(window.location.search));
      setActiveId(named.id);
      setView(named.view);
      if (named.id) setPanelOpen(true);
    },
  );
  // After useBackCloses, so it writes into the bookmark's own history step.
  // Only bookmarks in the list can be open; with paging (#6) a reload may need to load one.
  useOpenAddress(openId, view, turn);
  useRefreshWhileProcessing(bookmarks.filter((b) => b.processing).map((b) => b.id));

  /**
   * Shows a bookmark in the panel. `count`: The owner opened it, so it counts as an
   * open (spec 6.2). A bookmark that shows itself right after being saved
   * doesn't count, or every new save would look "opened".
   */
  function open(id: string, count = true) {
    setActiveId(id);
    // A bookmark always opens on Page (spec 6.1).
    setView("page");
    setPanelOpen(true);
    if (count) {
      void bookmarkOpened(id).catch(() => {
        // Counting an open must never get in the way of reading.
      });
    }
  }

  // Select many (spec 4.5): null while not selecting. Ctrl-click (Cmd on a
  // Mac) adds or removes one and starts selecting; Shift-click selects the
  // range from the last one clicked.
  const [selected, setSelected] = useState<string[] | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  // "Add to category…" from a right-click: the bookmarks it's for.
  const [pickFor, setPickFor] = useState<string[] | null>(null);

  // Long-press a bookmark with a finger: it is selected (the owner, 2026-12-19).
  const longPress = useLongPress((id) => {
    if (selected === null) setActiveId(null);
    const now = selected ?? [];
    setSelected(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
    setAnchor(id);
  });

  function click(id: string, e: React.MouseEvent) {
    if (longPress.swallow()) return;
    const toggle = e.ctrlKey || e.metaKey;
    if (selected === null && !toggle && !e.shiftKey) return open(id);
    const now = selected ?? [];
    if (e.shiftKey && anchor) {
      const order = shown.map((b) => b.id);
      const a = order.indexOf(anchor);
      const z = order.indexOf(id);
      const [from, to] = [Math.min(a, z), Math.max(a, z)];
      if (from >= 0) {
        const range = order.slice(from, to + 1);
        setSelected([...now, ...range.filter((r) => !now.includes(r))]);
        return;
      }
    }
    setSelected(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
    setAnchor(id);
  }

  function startSelecting() {
    setSelected([]);
    setAnchor(null);
    // Selecting is a task on the list: the open bookmark steps aside.
    setActiveId(null);
  }

  // Escape stops selecting, like × on the bar.
  useEffect(() => {
    if (selected === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  function saved(id: string, openedExisting = false) {
    router.refresh();
    open(id, openedExisting);
  }

  return (
    <div
      className={cn(
        "min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)]",
        showPanel && "lg:grid-cols-[minmax(0,1fr)_var(--detail-w)]",
      )}
    >
      <main
        aria-busy={pending || undefined}
        className={cn(
          "overflow-y-auto transition-opacity",
          // While selecting, room for the selection bar above the tab bar, so
          // the last row isn't under it (one class or the other: both at once
          // would leave it to the style sheet's order). On a computer the bar
          // is the column's footer (mt-auto), so no room is needed.
          selected === null
            ? "pb-space-12"
            : "pb-[calc(var(--space-12)*2+var(--space-8))] lg:flex lg:flex-col lg:pb-0",
          pending && "opacity-50 delay-100",
        )}
      >
        <header className="flex h-bar items-center gap-space-1 px-gutter">
          {place ? (
            <Button
              variant="ghost"
              size="icon"
              asChild
              className={cn("-ml-space-2", inCategoriesTab && "hidden lg:inline-flex")}
            >
              <Link href="/" aria-label="Back to the Library">
                <ArrowLeft />
              </Link>
            </Button>
          ) : null}
          {inCategoriesTab ? (
            // On the phone a category lives in the Categories tab (spec 1b),
            // so Back returns to the tree, where the owner left it.
            <Button variant="ghost" size="icon" asChild className="-ml-space-2 lg:hidden">
              <Link
                href="/categories"
                aria-label="Back to Categories"
                onClick={(e) => {
                  if (previous !== "categories" || e.metaKey || e.ctrlKey || e.button !== 0) return;
                  // Straight from the tree: go back, so it keeps its scroll.
                  e.preventDefault();
                  router.back();
                }}
              >
                <ArrowLeft />
              </Link>
            </Button>
          ) : null}
          <h1 className="type-page min-w-0 flex-1 truncate">{place ? place.name : "Library"}</h1>
          {openCategory ? (
            <CategoryMoreButton category={openCategory} onSelectMany={startSelecting} />
          ) : null}
          {!place ? <LibraryMoreButton onSelectMany={startSelecting} /> : null}
        </header>
        <div className="px-gutter pb-space-3">
          <LibrarySearch
            onType={setTyped}
            filters={address.filters}
            onSearch={(q) => address.go({ q })}
            onShortcut={(next, rest) => address.go({ filters: next, q: rest })}
          />
          <FilterRow
            filters={address.filters}
            categories={categories}
            onChange={(next) => address.go({ filters: next })}
            onOpenPanel={() => setFiltersOpen(true)}
          />
        </div>
        <div className="flex min-h-control items-center gap-space-2 px-gutter pb-space-2">
          <p className="type-meta flex-1 text-ink-3" aria-live="polite">
            {shown.length} {shown.length === 1 ? "bookmark" : "bookmarks"}
            {shownFor ? ` for “${shownFor}”` : ""}
            {shownFor && address.sort === "best" ? ", best match first" : ""}
          </p>
          <SortMenu
            sort={address.sort}
            searching={!!shownFor}
            onSort={(next) => {
              address.go({ sort: next, shuffle: next === "random" });
              // A sort picked for a search is for that search only.
              if (shownFor) return;
              // A category remembers its sort in the database. Other places
              // keep it in a cookie set right here: setting it from the
              // server would make Next.js draw the whole page a second time.
              if (where.kind === "category") void rememberCategorySort(where.id, next);
              else
                document.cookie = `${sortCookieName(where.kind)}=${next}; path=/; max-age=31536000; samesite=lax`;
            }}
          />
        </div>
        <FiltersPanel
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          place={where}
          query={query}
          filters={address.filters}
          categories={categories}
          onChange={(next) => address.go({ filters: next })}
        />
        {shown.length ? (
          <ul aria-label="Bookmarks">
            {shown.map((b) => (
              <li key={b.id} className="[&+&]:shadow-[inset_0_var(--border-w)_0_var(--line)]">
                <ContextMenu>
                  <ContextMenuTrigger asChild {...longPress.handlers(b.id)}>
                    <div>
                      <BookmarkRow
                        bookmark={b}
                        active={showPanel && b.id === activeId}
                        onOpen={(e) => click(b.id, e)}
                        selected={selected ? selected.includes(b.id) : undefined}
                      />
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem
                      onSelect={() => setPickFor(selected?.includes(b.id) ? selected : [b.id])}
                    >
                      <FolderPlus />
                      Add to category…
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              </li>
            ))}
          </ul>
        ) : instant ? null : only === "favorite" ? (
          <EmptyState
            icon={Star}
            title="No favorites yet"
            text="Press the star on a bookmark to find it here."
          />
        ) : only === "archived" ? (
          <EmptyState
            icon={Archive}
            title="Nothing archived"
            text="Archived bookmarks leave the Library, and show here with the Archived filter on."
          />
        ) : filtering ? (
          <EmptyState
            drawing="search"
            title="No bookmarks match these filters"
            text={query ? "Try fewer words, or remove a filter." : "Remove a filter to see more."}
            action={
              <Button variant="secondary" onClick={() => address.go({ filters: noFilters })}>
                Clear all filters
              </Button>
            }
          />
        ) : query ? (
          <EmptyState
            drawing="search"
            title="Nothing found"
            text="Try fewer or shorter words. Search looks at titles, descriptions, notes and links."
          />
        ) : place?.id === "inbox" ? (
          <EmptyState
            drawing="inbox"
            title="Inbox is clear"
            text="Every bookmark has a category."
          />
        ) : place ? (
          <EmptyState
            drawing="inbox"
            title="Nothing here yet"
            text="Add bookmarks to this category from their Details tab."
          />
        ) : (
          <EmptyState
            drawing="inbox"
            title="Nothing saved yet"
            text="Press + New to save a link or write a note."
          />
        )}
        {selected !== null ? (
          <SelectionBar
            // Only what's on screen: a search or filter can hide selected ones,
            // and an action must never change bookmarks the owner can't see.
            ids={selected.filter((id) => shown.some((b) => b.id === id))}
            archived={address.filters.archived}
            act={act}
            list={bookmarks}
            onDone={() => setSelected(null)}
            onStop={() => setSelected(null)}
          />
        ) : null}
      </main>
      <AddToCategoryDialog
        ids={pickFor}
        act={act}
        list={bookmarks}
        onClose={() => setPickFor(null)}
      />
      {/* On a phone the sidebar is hidden, so "+ New" floats above the tab bar (spec 1b). */}
      {/* While selecting, the bar takes this spot. */}
      {selected === null ? (
        <Button
          size="icon"
          aria-label="New: save a link or write a note"
          onClick={openNew}
          className="fixed right-space-4 bottom-[calc(var(--tabbar-h)+var(--space-4))] z-(--z-tabbar) size-tap rounded-md shadow-sm lg:hidden [&_svg]:size-icon-lg"
        >
          <Plus />
        </Button>
      ) : null}
      <NewDialog
        key={newKey}
        open={newOpen}
        onOpenChange={setNewOpen}
        onSaved={saved}
        onShown={(row) => {
          setJustSaved((now) => [row, ...now.filter((j) => j.id !== row.id)]);
          // The server's list has it well before this; never keep one for good.
          setTimeout(() => setJustSaved((now) => now.filter((j) => j !== row)), JUST_SAVED_MS);
        }}
        onGone={(id) => setJustSaved((now) => now.filter((j) => j.id !== id))}
        draft={boxDraft}
        onLost={(lost, error) => {
          setLostDraft(lost);
          say({ text: `${error} What you typed is back in "+ New".` });
        }}
      />
      {showPanel && active ? (
        <BookmarkPanel
          key={active.id}
          bookmark={active}
          at={bookmarks.indexOf(active)}
          act={act}
          categories={categories}
          tab={view}
          onTabChange={setView}
          onClose={closePanel}
        />
      ) : null}
    </div>
  );
}
