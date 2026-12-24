"use client";

import {
  findCategories,
  flatten,
  buildTree,
  hasExactName,
  MAX_DEPTH,
  type CategoryNode,
} from "@shoebox/core/organize";
import {
  ChevronDown,
  ChevronRight,
  FolderPlus,
  ListTree,
  Square,
  SquareCheckBig,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../components/button";
import { Icon } from "../icon";
import { cn } from "../lib/utils";
import { Chip } from "./chip";
import { SearchField } from "./search-field";

export type PickerCategory = {
  id: string;
  name: string;
  parent_id: string | null;
  icon?: LucideIcon;
};

type CategoryPickerProps = {
  categories: PickerCategory[];
  /** Ids of the ticked categories. */
  picked: string[];
  onPickedChange: (ids: string[]) => void;
  /** Guesses for this page (`offerCategories`), shown as chips before anything is typed. */
  suggested: string[];
  /** Creates a category and returns its id, or a plain-English problem. */
  onCreate: (name: string, parentId: string | null) => Promise<{ id: string } | { error: string }>;
};

/**
 * The one category picker (spec 2.1), used when editing a bookmark, in the
 * Vivaldi popup and on the phone's save sheet. Typing finds categories by
 * any part of their path; a new name is created and ticked in one tap
 * (SAVE-9). "Browse all" shows the whole tree.
 *
 * Put it in a flex column with a height limit: the search box and "Create"
 * then stay in view and only the list under them scrolls (Issue 135).
 */
export function CategoryPicker({
  categories,
  picked,
  onPickedChange,
  suggested,
  onCreate,
}: CategoryPickerProps) {
  const [query, setQuery] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [parentId, setParentId] = useState<string | null>(null);
  const [choosingParent, setChoosingParent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chipOrder, setChipOrder] = useState<string[]>(() => [
    ...new Set([...picked, ...suggested]),
  ]);
  const all = flatten(buildTree(categories));
  const byId = new Map(all.map((n) => [n.category.id, n]));
  const ticked = new Set(picked);

  function toggle(id: string) {
    onPickedChange(ticked.has(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  }

  async function create() {
    const name = query.trim();
    if (!name || busy) return;
    setBusy(true);
    const made = await onCreate(name, parentId);
    setBusy(false);
    if ("error" in made) {
      setProblem(made.error);
      return;
    }
    setProblem(null);
    onPickedChange([...picked, made.id]);
    setQuery("");
    setParentId(null);
    setChoosingParent(false);
  }

  const typed = query.trim();
  const found = typed ? findCategories(typed, categories) : [];
  const canCreate = typed !== "" && !hasExactName(typed, categories);
  // A new category can go at the top or inside anything not already at the deepest level.
  const parents = all.filter((n) => n.depth < MAX_DEPTH);

  const createRow = canCreate ? (
    <div className="flex shrink-0 flex-col gap-space-2">
      <div className="flex items-center gap-space-2">
        <button
          type="button"
          onClick={create}
          disabled={busy}
          className="type-control flex min-h-control min-w-0 flex-1 items-center gap-space-3 rounded-md px-space-2 text-left hover:bg-surface-2"
        >
          <Icon icon={FolderPlus} />
          <span className="min-w-0 wrap-break-word">
            Create “<b className="font-semibold">{typed}</b>”
            {parentId ? ` inside ${byId.get(parentId)?.path ?? ""}` : ""}
          </span>
        </button>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={choosingParent}
          onClick={() => setChoosingParent((v) => !v)}
        >
          inside…
        </Button>
      </div>
      {problem ? (
        <p role="alert" className="type-small text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  ) : null;

  // Every place it could go, so it scrolls with the list instead of pushing it away.
  const parentChoice =
    canCreate && choosingParent ? (
      <div
        className="flex flex-wrap items-center gap-space-2"
        role="group"
        aria-label="Put it inside"
      >
        <span className="type-meta text-ink-3">Put it inside:</span>
        <Chip label="Top level" selected={parentId === null} onClick={() => setParentId(null)} />
        {parents.map((n) => (
          <Chip
            key={n.category.id}
            {...pathLabel(n)}
            selected={parentId === n.category.id}
            onClick={() => setParentId(n.category.id)}
          />
        ))}
      </div>
    ) : null;

  const search = (
    <SearchField
      value={query}
      onValueChange={(v) => {
        setQuery(v);
        setProblem(null);
      }}
      className="shrink-0"
      label={browsing ? "Search all categories" : "Search or create a category"}
      placeholder={browsing ? "Search all categories" : "Search or create a category"}
    />
  );

  if (browsing) {
    return (
      <div className="flex min-h-0 min-w-0 flex-col gap-space-3">
        {search}
        {createRow}
        <ScrollArea topOn={`${typed} ${choosingParent}`}>
          {parentChoice}
          <CategoryTree
            tree={buildTree(categories)}
            query={typed}
            ticked={ticked}
            onToggle={toggle}
          />
        </ScrollArea>
        <Button
          variant="outline"
          className="shrink-0 self-start"
          onClick={() => setBrowsing(false)}
        >
          Back to the short list
        </Button>
      </div>
    );
  }

  // The chips keep their places while the picker is open, so ticking several
  // in a row never moves the next one from under the finger. Ticked ones lead
  // when it opens; anything new (made here, or ticked from search) joins the end.
  const joining = [...picked, ...suggested].filter((id) => !chipOrder.includes(id));
  if (joining.length) setChipOrder([...new Set([...chipOrder, ...joining])]);
  const chipIds = [...new Set([...chipOrder, ...joining])].filter((id) => byId.has(id));
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-space-3">
      {search}
      {createRow}
      {typed ? (
        <ScrollArea topOn={`${typed} ${choosingParent}`}>
          {parentChoice}
          <ul aria-label="Matching categories" className="flex flex-col">
            {found.map((n) => (
              <li key={n.category.id}>
                <TickRow node={n} ticked={ticked.has(n.category.id)} onToggle={toggle} showPath />
              </li>
            ))}
          </ul>
        </ScrollArea>
      ) : (
        <ScrollArea topOn="chips" className="flex-row flex-wrap">
          {/* First, so guesses that arrive late never push it from under a finger. */}
          <Chip label="Browse all" icon={ListTree} onClick={() => setBrowsing(true)} />
          {chipIds.map((id) => {
            const n = byId.get(id)!;
            return (
              <Chip
                key={id}
                {...pathLabel(n)}
                icon={n.category.icon}
                selected={ticked.has(id)}
                onClick={() => toggle(id)}
              />
            );
          })}
        </ScrollArea>
      )}
    </div>
  );
}

/**
 * A chip's words for a nested category. A path too long for a phone's width
 * keeps its end, the part that tells it apart; the whole path stays its name
 * for screen readers and on pointing at it.
 */
function pathLabel(n: CategoryNode<PickerCategory>) {
  if (n.depth === 1 || n.path.length <= LONGEST_PATH) return { label: n.path };
  return { label: `… › ${n.category.name}`, title: n.path, "aria-label": n.path };
}

/** How many letters of a path fit on a chip on a narrow phone. */
const LONGEST_PATH = 30;

/**
 * The part that scrolls when the picker is short of room. It keeps a row
 * on show, and room at the sides so focus rings aren't cut off.
 */
function ScrollArea({
  topOn,
  className,
  children,
}: {
  /** When this changes, the list starts from its top: new results, or the "inside" choices. */
  topOn: string;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = 0;
  }, [topOn]);
  return (
    <div
      ref={box}
      data-slot="category-picker-list"
      className={cn(
        "-m-space-1 flex min-h-tap flex-col gap-space-2 overflow-y-auto overscroll-contain p-space-1",
        className,
      )}
    >
      {children}
    </div>
  );
}

function TickRow({
  node,
  ticked,
  onToggle,
  showPath = false,
  note,
}: {
  node: CategoryNode<PickerCategory>;
  ticked: boolean;
  onToggle: (id: string) => void;
  showPath?: boolean;
  note?: string;
}) {
  const c = node.category;
  const parentPath = showPath ? node.path.slice(0, -c.name.length) : "";
  return (
    <button
      type="button"
      aria-pressed={ticked}
      onClick={() => onToggle(c.id)}
      className={cn(
        "type-control flex min-h-control w-full items-center gap-space-3 rounded-md px-space-2 text-left hover:bg-surface-2",
        ticked && "font-semibold text-accent-ink",
      )}
    >
      {c.icon ? <Icon icon={c.icon} /> : null}
      <span className="min-w-0 flex-1 wrap-break-word">
        {parentPath ? <span className="font-normal text-ink-3">{parentPath}</span> : null}
        {c.name}
        {note ? <span className="type-meta font-normal text-ink-3"> {note}</span> : null}
      </span>
      <Icon icon={ticked ? SquareCheckBig : Square} className={ticked ? "" : "text-ink-3"} />
    </button>
  );
}

/** "Browse all": the indented tree. Ticking a parent ticks only that parent. */
function CategoryTree({
  tree,
  query,
  ticked,
  onToggle,
}: {
  tree: CategoryNode<PickerCategory>[];
  query: string;
  ticked: Set<string>;
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const q = query.toLowerCase();
  // Branches opened or closed by hand during this search; the next one starts afresh,
  // and clearing the search brings back the branches that were open before it.
  const [flipped, setFlipped] = useState<{ q: string; ids: Set<string> }>({ q, ids: new Set() });
  const byHand = flipped.q === q ? flipped.ids : new Set<string>();
  const hit = (n: CategoryNode<PickerCategory>): boolean =>
    n.category.name.toLowerCase().includes(q) || n.children.some(hit);

  const toggleBranch = (id: string) => {
    const next = new Set(q ? byHand : open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    if (q) setFlipped({ q, ids: next });
    else setOpen(next);
  };

  const rows = (nodes: CategoryNode<PickerCategory>[], all = !q): ReactNode =>
    nodes
      .filter((n) => all || hit(n))
      .map((n) => {
        const id = n.category.id;
        // Searching opens the branches with matches; one without any shows all it holds.
        const matchInside = !!q && n.children.some(hit);
        const isOpen = q ? matchInside !== byHand.has(id) : open.has(id);
        const inside = isOpen
          ? 0
          : flatten(n.children).filter((d) => ticked.has(d.category.id)).length;
        return (
          <li key={id}>
            <div
              className="flex items-center"
              style={{ paddingLeft: `calc(${n.depth - 1} * var(--space-6))` }}
            >
              {n.children.length ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? "Collapse" : "Expand"} ${n.category.name}`}
                  // The same width as the gap in rows without an arrow, so names line up.
                  className="size-control-sm"
                  onClick={() => toggleBranch(id)}
                >
                  <Icon icon={isOpen ? ChevronDown : ChevronRight} className="text-ink-3" />
                </Button>
              ) : (
                <span className="size-control-sm shrink-0" />
              )}
              <TickRow
                node={n}
                ticked={ticked.has(id)}
                onToggle={onToggle}
                note={inside ? `(${inside}) ticked inside` : undefined}
              />
            </div>
            {isOpen ? <ul>{rows(n.children, !matchInside)}</ul> : null}
          </li>
        );
      });

  const list = rows(tree);
  return (
    <ul aria-label="All categories" className="flex flex-col">
      {Array.isArray(list) && list.length ? (
        list
      ) : (
        <li className="type-small px-space-2 text-ink-3">No category matches.</li>
      )}
    </ul>
  );
}
