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
import { useRef, useState } from "react";
import { Button } from "../components/button";
import { Icon } from "../icon";
import { cn } from "../lib/utils";
import { CategoryChip } from "./category-chip";
import { Chip } from "./chip";
import { SearchField } from "./search-field";

export type PickerCategory = {
  id: string;
  name: string;
  parent_id: string | null;
  icon?: LucideIcon;
};

/** A category that doesn't exist yet, which the AI suggests for this bookmark (spec 4.4). */
export type NewCategoryIdea = { id: string; name: string; parentId: string | null };

type CategoryPickerProps = {
  categories: PickerCategory[];
  /** Ids of the ticked categories. */
  picked: string[];
  onPickedChange: (ids: string[]) => void;
  /** Guesses for this page (`offerCategories`), shown as chips before anything is typed. */
  suggested: string[];
  /** New categories the AI suggests, shown as dashed amber chips with a × (spec 2.1). */
  ideas?: NewCategoryIdea[];
  /** An idea was added: its category now exists, with this id. */
  onIdeaAdded?: (ideaId: string, categoryId: string) => void;
  onIdeaSkipped?: (ideaId: string) => void;
  /** Creates a category and returns its id, or a plain-English problem. */
  onCreate: (name: string, parentId: string | null) => Promise<{ id: string } | { error: string }>;
};

/**
 * The one category picker (spec 2.1), used when editing a bookmark, in the
 * Vivaldi popup and on the phone's save sheet. Typing finds categories by
 * any part of their path; a new name is created and ticked in one tap
 * (SAVE-9). "Browse all" shows the whole tree.
 */
export function CategoryPicker({
  categories,
  picked,
  onPickedChange,
  suggested,
  ideas = [],
  onIdeaAdded,
  onIdeaSkipped,
  onCreate,
}: CategoryPickerProps) {
  const [query, setQuery] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [parentId, setParentId] = useState<string | null>(null);
  const [choosingParent, setChoosingParent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [chipOrder, setChipOrder] = useState<string[]>(() => [
    ...new Set([...picked, ...suggested, ...ideas.map(ideaKey)]),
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

  async function addIdea(idea: NewCategoryIdea) {
    if (busy) return;
    setBusy(true);
    const made = await onCreate(idea.name, idea.parentId);
    setBusy(false);
    if ("error" in made) return setProblem(made.error);
    setProblem(null);
    // The new category takes the amber chip's place, so nothing moves.
    setChipOrder((order) => order.map((key) => (key === ideaKey(idea) ? made.id : key)));
    onPickedChange([...picked, made.id]);
    onIdeaAdded?.(idea.id, made.id);
    setQuery("");
    keepFocus();
  }

  // The pressed chip goes away. Focus stays in the picker, so the keyboard
  // carries on from here, and not on the search box, which opens a phone's keyboard.
  function keepFocus() {
    root.current?.focus();
  }

  const ideaChip = (idea: NewCategoryIdea) => (
    <CategoryChip
      key={ideaKey(idea)}
      label={idea.name}
      inside={idea.parentId ? byId.get(idea.parentId)?.path : undefined}
      suggestion="new"
      size="md"
      onAdd={() => void addIdea(idea)}
      onRemove={() => {
        onIdeaSkipped?.(idea.id);
        keepFocus();
      }}
    />
  );

  const typed = query.trim();
  const ideasFound = typed
    ? ideas.filter((idea) => idea.name.toLowerCase().includes(typed.toLowerCase()))
    : [];
  const found = typed ? findCategories(typed, categories) : [];
  const canCreate = typed !== "" && !hasExactName(typed, categories);
  // A new category can go at the top or inside anything not already at the deepest level.
  const parents = all.filter((n) => n.depth < MAX_DEPTH);

  // While searching, each says where it would go, next to "Create" for the top level.
  const foundIdeas = ideasFound.length ? (
    <ul aria-label="Suggested new categories" className="flex flex-col gap-space-2 pb-space-2">
      {ideasFound.map((idea) => (
        <li key={idea.id} className="flex min-w-0 items-center gap-space-2">
          {ideaChip(idea)}
          {idea.parentId ? (
            <span className="type-small min-w-0 truncate text-ink-3">
              in {byId.get(idea.parentId)?.path}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  ) : null;

  const problemLine = problem ? (
    <p role="alert" className="type-small text-danger">
      {problem}
    </p>
  ) : null;

  const createRow = canCreate ? (
    <div className="flex flex-col gap-space-2">
      <div className="flex items-center gap-space-2">
        <button
          type="button"
          onClick={create}
          disabled={busy}
          className="type-control flex min-h-control flex-1 items-center gap-space-3 rounded-md px-space-2 text-left hover:bg-surface-2"
        >
          <Icon icon={FolderPlus} />
          <span>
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
      {choosingParent ? (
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
              label={n.path}
              selected={parentId === n.category.id}
              onClick={() => setParentId(n.category.id)}
            />
          ))}
        </div>
      ) : null}
      {problemLine}
    </div>
  ) : null;

  const search = (
    <SearchField
      value={query}
      onValueChange={(v) => {
        setQuery(v);
        setProblem(null);
      }}
      label={browsing ? "Search all categories" : "Search or create a category"}
      placeholder={browsing ? "Search all categories" : "Search or create a category"}
    />
  );

  if (browsing) {
    return (
      <div ref={root} tabIndex={-1} className="flex min-w-0 flex-col gap-space-3 outline-none">
        {search}
        {foundIdeas}
        <CategoryTree
          tree={buildTree(categories)}
          query={typed}
          ticked={ticked}
          onToggle={toggle}
        />
        {createRow}
        <Button variant="outline" className="self-start" onClick={() => setBrowsing(false)}>
          Back to the short list
        </Button>
      </div>
    );
  }

  // The chips keep their places while the picker is open, so ticking several
  // in a row never moves the next one from under the finger. Ticked ones lead
  // when it opens; anything new (made here, or ticked from search) joins the end.
  const joining = [...picked, ...suggested, ...ideas.map(ideaKey)].filter(
    (id) => !chipOrder.includes(id),
  );
  if (joining.length) setChipOrder([...new Set([...chipOrder, ...joining])]);
  const chipIds = [...new Set([...chipOrder, ...joining])];
  const ideaByKey = new Map(ideas.map((idea) => [ideaKey(idea), idea]));
  return (
    <div ref={root} tabIndex={-1} className="flex min-w-0 flex-col gap-space-3 outline-none">
      {search}
      {typed ? (
        <div className="flex flex-col">
          {foundIdeas}
          {createRow}
          <ul aria-label="Matching categories" className="flex flex-col">
            {found.map((n) => (
              <li key={n.category.id}>
                <TickRow node={n} ticked={ticked.has(n.category.id)} onToggle={toggle} showPath />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-wrap gap-space-2">
          {/* First, so guesses that arrive late never push it from under a finger. */}
          <Chip label="Browse all" icon={ListTree} onClick={() => setBrowsing(true)} />
          {chipIds.map((id) => {
            const idea = ideaByKey.get(id);
            if (idea) return ideaChip(idea);
            const n = byId.get(id);
            if (!n) return null;
            return (
              <Chip
                key={id}
                label={n.path}
                title={n.path}
                icon={n.category.icon}
                selected={ticked.has(id)}
                onClick={() => toggle(id)}
              />
            );
          })}
        </div>
      )}
      {typed ? null : problemLine}
    </div>
  );
}

/** An idea's place among the chips, which are otherwise kept by category id. */
function ideaKey(idea: NewCategoryIdea) {
  return `idea:${idea.id}`;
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
      <span className="flex-1">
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
  const hit = (n: CategoryNode<PickerCategory>): boolean =>
    n.category.name.toLowerCase().includes(q) || n.children.some(hit);

  const rows = (nodes: CategoryNode<PickerCategory>[]): React.ReactNode =>
    nodes
      .filter((n) => !q || hit(n))
      .map((n) => {
        const id = n.category.id;
        // Searching opens the branches with matches.
        const isOpen = q ? n.children.some(hit) : open.has(id);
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
                  onClick={() =>
                    setOpen((s) => {
                      const next = new Set(s);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    })
                  }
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
            {isOpen ? <ul>{rows(n.children)}</ul> : null}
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
