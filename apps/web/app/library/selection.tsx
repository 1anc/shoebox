"use client";

import {
  Archive,
  ArchiveRestore,
  Ellipsis,
  FolderPlus,
  Hash,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { CategoryPicker } from "@shoebox/ui/shoebox/category-picker";
import { swallowTap } from "@shoebox/ui/lib/swallow-tap";
import { cn } from "@shoebox/ui/lib/utils";
import type { BookmarkChange } from "./bookmark-changes";
import {
  type AddedLink,
  addToCategories,
  archiveMany,
  favoriteMany,
  restoreMany,
  tagMany,
  takeOutOfCategories,
  trashMany,
  untagMany,
} from "./bulk-actions";
import { createCategory } from "./category-actions";
import { categoryGlyph } from "./category-icon";
import { useFrame } from "./frame";
import type { Instant } from "./instant";
import type { LibraryBookmark, LibraryCategory, TagRef } from "./types";
import { useRecentCategories } from "./use-recent-categories";

const count = (n: number) => (n === 1 ? "1 bookmark" : `${n} bookmarks`);

/** Takes an action that shows at once (architecture pattern 14). */
export type Act = (action: Instant<BookmarkChange>) => void;

/** Each bookmark's values before a change, for an Undo that is instant too. */
function setBack(
  list: LibraryBookmark[],
  ids: string[],
  pick: (b: LibraryBookmark) => Partial<LibraryBookmark>,
) {
  return {
    many: list.filter((b) => ids.includes(b.id)).map((b) => ({ id: b.id, set: pick(b) })),
  };
}

/** Puts them back where they were in the list, top first. */
function putBack(list: LibraryBookmark[], ids: string[]): BookmarkChange {
  return {
    many: list.map((b, at) => ({ put: b, at })).filter(({ put }) => ids.includes(put.id)),
  };
}

/**
 * Puts bookmarks in categories, with Undo, at once (spec 4.5, architecture
 * pattern 14). Shared by the bar and the right-click menu.
 */
export function useAddToCategories(act: Act, list: LibraryBookmark[]) {
  const { categories } = useFrame();
  const [, remember] = useRecentCategories();
  return (ids: string[], categoryIds: string[]) => {
    const refs = categoryIds
      .map((id) => categories.find((c) => c.id === id))
      .filter((c): c is LibraryCategory => !!c)
      .map((c) => ({ id: c.id, name: c.name, icon: c.icon }));
    // Only links that are new are added, and Undo takes out exactly the ones
    // the server says it added (not what this screen thought was new).
    let saving: ReturnType<typeof addToCategories> | null = null;
    categoryIds.forEach(remember);
    const names = refs.map((c) => `“${c.name}”`);
    act({
      change: {
        many: list
          .filter((b) => ids.includes(b.id))
          .map((b) => ({
            id: b.id,
            set: {
              categories: [
                ...b.categories,
                ...refs.filter((r) => !b.categories.some((c) => c.id === r.id)),
              ],
            },
          })),
      },
      run: async () => {
        const done = await (saving = addToCategories(ids, categoryIds));
        return done.ok ? { ok: true } : done;
      },
      text: `Added ${count(ids.length)} to ${names.length === 1 ? names[0] : `${names.length} categories`}`,
      undo: {
        change: setBack(list, ids, (b) => ({ categories: b.categories })),
        run: async () => {
          const done = await (saving ?? addToCategories(ids, categoryIds));
          return done.ok ? takeOutOfCategories(done.added) : done;
        },
      },
    });
  };
}

/**
 * "Add to category…" for some bookmarks (spec 4.5): the shared category
 * picker. Categories ticked here are added; categories the bookmarks already
 * have stay.
 */
export function AddToCategoryDialog({
  ids,
  act,
  list,
  onClose,
}: {
  /** The bookmarks to add; null when closed. */
  ids: string[] | null;
  act: Act;
  /** The bookmarks on screen. */
  list: LibraryBookmark[];
  onClose: (added: boolean) => void;
}) {
  const { categories } = useFrame();
  const add = useAddToCategories(act, list);
  const [picked, setPicked] = useState<string[]>([]);
  const [extra, setExtra] = useState<LibraryCategory[]>([]);
  const all = [...categories, ...extra.filter((e) => !categories.some((c) => c.id === e.id))];
  const [recent] = useRecentCategories();
  const suggested = [
    ...recent.filter((id) => all.some((c) => c.id === id)),
    ...[...all].sort((x, y) => y.count - x.count).map((c) => c.id),
  ]
    .filter((id, i, list) => list.indexOf(id) === i)
    .slice(0, 6);

  function done() {
    const added = !!ids && picked.length > 0;
    if (added) add(ids, picked);
    setPicked([]);
    onClose(added);
  }

  return (
    <Dialog open={ids !== null} onOpenChange={(o) => !o && done()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to category</DialogTitle>
          <DialogDescription>
            {/* Short, like Add a tag; categories they're in now always stay. */}
            {ids ? `To ${count(ids.length)}.` : ""}
          </DialogDescription>
        </DialogHeader>
        <CategoryPicker
          categories={all.map((c) => ({
            id: c.id,
            name: c.name,
            parent_id: c.parent_id,
            ...categoryGlyph(c.icon),
          }))}
          picked={picked}
          onPickedChange={setPicked}
          suggested={suggested}
          onCreate={async (name, parentId) => {
            const made = await createCategory(name, parentId);
            if ("id" in made)
              setExtra((e) => [
                ...e,
                {
                  id: made.id,
                  name: name.trim(),
                  parent_id: parentId,
                  icon: "",
                  pinned: false,
                  count: 0,
                },
              ]);
            return made;
          }}
        />
        <DialogFooter>
          <Button onClick={done}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Add tag" for the selected bookmarks: an existing tag, or a new one. */
function TagManyDialog({
  ids,
  act,
  list,
  onClose,
}: {
  ids: string[] | null;
  act: Act;
  list: LibraryBookmark[];
  onClose: (added: boolean) => void;
}) {
  const { tags } = useFrame();
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const q = typed.trim().replace(/^#+/, "").toLowerCase();
  const offered = tags
    .filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.aliases.some((a) => a.toLowerCase().includes(q)),
    )
    .slice(0, 8);
  const exact = tags.some(
    (t) => t.name.toLowerCase() === q || t.aliases.some((a) => a.toLowerCase() === q),
  );

  function add(typedName: string) {
    if (!ids) return;
    const name = typedName.trim().replace(/^#+/, "");
    if (name.length > 50) return setProblem("A tag can be at most 50 characters.");
    const key = name.toLowerCase();
    const known = tags.find(
      (t) => t.name.toLowerCase() === key || t.aliases.some((a) => a.toLowerCase() === key),
    );
    // A new tag shows under a stand-in id until the server's answer brings the real one.
    const tag: TagRef = known ? { id: known.id, name: known.name } : { id: `new:${key}`, name };
    const these = ids;
    let saving: ReturnType<typeof tagMany> | null = null;
    setTyped("");
    setProblem(null);
    onClose(true);
    act({
      change: {
        many: list
          .filter((b) => these.includes(b.id))
          .map((b) => ({
            id: b.id,
            set: {
              tags: b.tags.some((t) => t.name.toLowerCase() === tag.name.toLowerCase())
                ? b.tags
                : [...b.tags, tag],
            },
          })),
      },
      run: async () => {
        const done = await (saving = tagMany(these, name));
        return done.ok ? { ok: true } : done;
      },
      text: `Tagged ${count(these.length)} #${tag.name}`,
      undo: {
        change: setBack(list, these, (b) => ({ tags: b.tags })),
        // Takes the tag off only the bookmarks that didn't have it.
        run: async () => {
          const done = await (saving ?? tagMany(these, name));
          return done.ok ? untagMany(done.added, done.tag.id) : done;
        },
      },
    });
  }

  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(o) => {
        if (!o) {
          setTyped("");
          setProblem(null);
          onClose(false);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a tag</DialogTitle>
          <DialogDescription>{ids ? `To ${count(ids.length)}.` : ""}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (q) add(typed);
          }}
        >
          <input
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Type a tag, then Enter"
            aria-label="Tag"
            className="type-body h-control w-full rounded-md border border-input bg-field px-space-3 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </form>
        {problem ? (
          <p role="alert" className="type-small text-danger">
            {problem}
          </p>
        ) : null}
        <ul aria-label="Offered tags" className="flex flex-wrap gap-space-2">
          {offered.map((t) => (
            <li key={t.id}>
              <Button variant="outline" size="sm" onClick={() => add(t.name)}>
                #{t.name}
              </Button>
            </li>
          ))}
          {q && !exact ? (
            <li>
              <Button variant="outline" size="sm" onClick={() => add(typed)}>
                <Plus />
                New tag “{typed.trim().replace(/^#+/, "")}”
              </Button>
            </li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The selection bar (spec 4.5, Select many): how many are selected, Add to
 * category, Favorite and Archive, and a ⋯ menu with Add tag and Move to Trash
 * (red, last), each with Undo, and × to stop selecting. It sits along the
 * bottom of the list.
 */
export function SelectionBar({
  ids,
  archived,
  act,
  list,
  onDone,
  onStop,
}: {
  ids: string[];
  act: Act;
  /** The bookmarks on screen. */
  list: LibraryBookmark[];
  /** The list shows archived bookmarks: the bar offers Unarchive instead. */
  archived: boolean;
  /** Archive or Trash took them out of the list: the selection ends. */
  onDone: () => void;
  onStop: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const [tagging, setTagging] = useState(false);
  const none = !ids.length;

  // Favorites: stars all of them, or, when all already have a star, takes the stars off.
  const picked = list.filter((b) => ids.includes(b.id));
  const allStarred = picked.length > 0 && picked.every((b) => b.favorite);
  function favorite() {
    const want = !allStarred;
    const these = picked.filter((b) => !!b.favorite !== want).map((b) => b.id);
    act({
      change: { many: these.map((id) => ({ id, set: { favorite: want } })) },
      run: () => favoriteMany(these, want),
      text: want
        ? `Added ${count(these.length)} to Favorites`
        : `Took ${count(these.length)} out of Favorites`,
      undo: {
        change: setBack(list, these, (b) => ({ favorite: b.favorite })),
        run: () => favoriteMany(these, !want),
      },
    });
  }

  // Archive and Trash take them out of this list at once; Undo puts them back where they were.
  function archive() {
    const these = ids;
    onDone();
    act({
      change: { many: these.map((id) => ({ id, hide: true as const })) },
      run: () => archiveMany(these, !archived),
      text: `${archived ? "Unarchived" : "Archived"} ${count(these.length)}`,
      undo: { change: putBack(list, these), run: () => archiveMany(these, archived) },
    });
  }

  function trash() {
    const these = ids;
    onDone();
    act({
      change: { many: these.map((id) => ({ id, hide: true as const })) },
      run: () => trashMany(these),
      text: `Moved ${count(these.length)} to Trash`,
      undo: { change: putBack(list, these), run: () => restoreMany(these) },
    });
  }

  // The Undo notice sits just above the bar when the bar is near the bottom
  // of the screen, so it never covers it. Measured, because where the bar
  // ends up depends on the screen, the list's length and scrolling.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const NOTICE_H = 48; // the notice's height, with room to spare
    const place = () => {
      const r = el.getBoundingClientRect();
      const h = window.innerHeight;
      // On the phone the bar sits right above the tab bar, where the notice
      // goes, so the notice always moves up. On a computer, only when the bar
      // has reached the bottom of the screen.
      const phone = !window.matchMedia("(min-width: 1024px)").matches;
      const noticeBottom = h - 16;
      const covers = phone || (r.bottom > noticeBottom - NOTICE_H && r.top < noticeBottom);
      if (covers) root.style.setProperty("--notice-above-bar", `${h - r.top + 12}px`);
      else root.style.removeProperty("--notice-above-bar");
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      root.style.removeProperty("--notice-above-bar");
    };
  }, []);

  // Light on dark, like the Undo notice, so it stands out from the list.
  const onInk =
    "text-surface hover:bg-surface/15 hover:text-surface dark:hover:bg-surface/15 disabled:opacity-40";

  // The phone layout (also an unfolded foldable) is for thumbs: every target
  // is the full 48 px high there.
  // Icons on their own are a bit bigger; next to a name they are the usual 16 px.
  const glyph = "size-4 max-md:size-icon-lg";
  const square = cn(onInk, "max-lg:size-tap");
  const menuItem = "max-lg:min-h-tap max-lg:gap-space-3 max-lg:px-space-3";

  // Each action has its name next to its icon when there's room (from tablet
  // width); on a phone just the icon, with the name for screen readers.
  const action = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    extra?: { pressed?: boolean },
  ) => (
    <Button
      variant="ghost"
      size="sm"
      disabled={none}
      aria-pressed={extra?.pressed}
      className={cn(onInk, "max-lg:h-tap max-md:w-tap")}
      onClick={onClick}
    >
      {icon}
      <span className="max-md:sr-only">{label}</span>
    </Button>
  );

  return (
    // On a computer: the list column's footer, always at the bottom of the
    // window, on the page's own colour so no row shows under or below it.
    <div className="contents lg:sticky lg:bottom-0 lg:mt-auto lg:block lg:bg-background lg:px-gutter lg:pt-space-2 lg:pb-space-4">
      <div
        ref={bar}
        role="toolbar"
        aria-label="Selected bookmarks"
        // On the phone the page itself scrolls, under the tab bar: the bar sits
        // just above the tab bar, so it is always in reach.
        className="fixed inset-x-gutter bottom-[calc(var(--tabbar-h)+var(--space-2))] z-(--z-tabbar) flex items-center rounded-md bg-ink p-space-1 text-surface shadow-sm md:gap-space-1 lg:static lg:z-auto"
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Stop selecting"
          className={square}
          onClick={onStop}
        >
          <X className={glyph} />
        </Button>
        {/* A long count goes onto two lines rather than pushing a button off. */}
        <span className="type-control numbers-tabular min-w-0 flex-1 pl-space-1" aria-live="polite">
          {ids.length} selected
        </span>
        {/* The actions used most get buttons; the rarely used ones wait in ⋯
            (owner, 2026-12-19 and 2026-12-24), Move to Trash last, in red,
            after a line (design rule). */}
        {action("Add to category", <FolderPlus className={glyph} />, () => setPicking(true))}
        {/* One name that doesn't change; pressed when they all have a star. */}
        {action(
          "Favorite",
          <Star className={cn(glyph, allStarred && "fill-current")} />,
          favorite,
          {
            pressed: allStarred,
          },
        )}
        {action(
          archived ? "Unarchive" : "Archive",
          archived ? <ArchiveRestore className={glyph} /> : <Archive className={glyph} />,
          archive,
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              disabled={none}
              aria-label="More for the selected bookmarks"
              className={square}
            >
              <Ellipsis className={glyph} />
            </Button>
          </DropdownMenuTrigger>
          {/* Above the Undo notice, which can still be showing from the last action. */}
          <DropdownMenuContent
            align="end"
            side="top"
            className="z-(--z-toast) max-lg:min-w-52"
            onPointerDownOutside={swallowTap}
          >
            <DropdownMenuItem className={menuItem} onSelect={() => setTagging(true)}>
              <Hash />
              Add tag
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className={menuItem} onSelect={trash}>
              <Trash2 />
              Move to Trash
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AddToCategoryDialog
          ids={picking ? ids : null}
          act={act}
          list={list}
          // The selection stays, for the next action on the same bookmarks.
          onClose={() => setPicking(false)}
        />
        <TagManyDialog
          ids={tagging ? ids : null}
          act={act}
          list={list}
          onClose={() => setTagging(false)}
        />
      </div>
    </div>
  );
}
