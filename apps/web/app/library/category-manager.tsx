"use client";

import { buildTree, flatten, moveTargets, nameProblem } from "@shoebox/core/organize";
import {
  Ellipsis,
  FolderInput,
  SquareCheckBig,
  Pencil,
  Pin,
  PinOff,
  Shapes,
  Trash2,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@shoebox/ui/components/context-menu";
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
import { DangerButton, DangerDialogFooter } from "@shoebox/ui/shoebox/danger-button";
import { IconPicker } from "@shoebox/ui/shoebox/icon-picker";
import { inboxIfTrashed } from "./category-actions";
import type { CategoryChange } from "./category-changes";
import type { Instant } from "./instant";
import { send } from "./outbox-browser";
import type { LibraryCategory } from "./types";
import { useRecentIcons } from "./use-recent-icons";

type Action = "rename" | "move" | "trash" | "icon";
type Manage = {
  pin: (c: LibraryCategory) => void;
  start: (action: Action, c: LibraryCategory) => void;
  /** Opens the icon picker for a category just created (spec 2.1: optional, with Skip). */
  chooseIconAfterCreate: (c: LibraryCategory) => void;
  /**
   * Creates a category from the picker (spec 2.1). It shows everywhere at once;
   * the server confirms behind it (pattern 14). A name clash is caught here.
   */
  create: (
    name: string,
    parentId: string | null,
  ) => { category: LibraryCategory } | { error: string };
};

const ManageContext = createContext<Manage | null>(null);

/**
 * Managing a category (spec 4.1): Pin, Change icon, Rename, Move to… and
 * Move to Trash, from a right-click on a category or the ⋯ button of an open
 * category. The dialogs live here once, for the whole frame.
 */
export function CategoryManager({
  categories,
  act,
  children,
}: {
  categories: LibraryCategory[];
  /** Takes an action at once (instant.tsx); the server confirms behind it. */
  act: (action: Instant<CategoryChange>) => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const [action, setAction] = useState<Action | null>(null);
  const [target, setTarget] = useState<LibraryCategory | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Rename
  const [name, setName] = useState("");
  // Move to…
  const [find, setFind] = useState("");
  // Move to Trash
  const [inbox, setInbox] = useState<number | null>(null);
  // Change icon
  const [icon, setIcon] = useState("");
  const [justCreated, setJustCreated] = useState(false);
  const [recentIcons, rememberIcon] = useRecentIcons();

  // The categories inside one, at every level below it.
  const inside = (id: string) =>
    flatten(buildTree(categories))
      .find((n) => n.category.id === id)
      ?.children.flatMap((n) => flatten([n]).map((m) => m.category.id)) ?? [];
  const subtree = target ? inside(target.id) : [];

  const manage: Manage = {
    pin(c) {
      act({
        change: { id: c.id, set: { pinned: !c.pinned } },
        run: () =>
          send(`${c.pinned ? "Unpin" : "Pin"} “${c.name}”`, "pinCategory", c.id, !c.pinned),
      });
    },
    start(a, c) {
      setTarget(c);
      setAction(a);
      setProblem(null);
      setName(c.name);
      setFind("");
      setInbox(null);
      setIcon(c.icon);
      setJustCreated(false);
      if (a === "trash") void inboxIfTrashed([c.id, ...inside(c.id)]).then(setInbox);
    },
    chooseIconAfterCreate(c) {
      manage.start("icon", c);
      setJustCreated(true);
    },
    create(raw, parentId) {
      const name = raw.trim();
      const clash = nameProblem(name, parentId, categories);
      if (clash) return { error: clash };
      const category: LibraryCategory = {
        id: crypto.randomUUID(),
        name,
        parent_id: parentId,
        icon: "",
        pinned: false,
        count: 0,
      };
      act({
        change: { put: [category] },
        run: async () => {
          const made = await send(
            `Create the category “${name}”`,
            "createCategory",
            name,
            parentId,
            category.id,
          );
          return "id" in made ? { ok: true } : { ok: false, error: made.error };
        },
      });
      return { category };
    },
  };

  function close() {
    setAction(null);
  }

  // Every change shows at once and the dialog closes; the server confirms
  // behind it, and a refusal puts it back with a notice (architecture pattern 14).
  function rename(c: LibraryCategory, to: string) {
    const name = to.trim();
    // The name rules are checked here first, so a clash keeps the box open.
    const clash = nameProblem(name, c.parent_id, categories, c.id);
    if (clash) return setProblem(clash);
    close();
    act({
      change: { id: c.id, set: { name } },
      run: () => send(`Rename “${c.name}” to “${name}”`, "renameCategory", c.id, name),
      text: `Renamed to “${name}”`,
      undo: {
        change: { id: c.id, set: { name: c.name } },
        run: () => send(`Rename “${name}” back to “${c.name}”`, "renameCategory", c.id, c.name),
      },
    });
  }

  function move(c: LibraryCategory, to: LibraryCategory | null) {
    const from = c.parent_id;
    const clash = nameProblem(c.name, to?.id ?? null, categories, c.id);
    if (clash) return setProblem("There's already a category with this name there.");
    close();
    act({
      change: { id: c.id, set: { parent_id: to?.id ?? null } },
      run: () =>
        send(
          `Move “${c.name}” ${to ? `into “${to.name}”` : "to the top level"}`,
          "moveCategory",
          c.id,
          to?.id ?? null,
        ),
      text: to ? `Moved “${c.name}” into “${to.name}”` : `Moved “${c.name}” to the top level`,
      undo: {
        change: { id: c.id, set: { parent_id: from } },
        run: () => send(`Move “${c.name}” back`, "moveCategory", c.id, from),
      },
    });
  }

  function changeIcon(c: LibraryCategory, to: string) {
    const from = c.icon;
    close();
    rememberIcon(to);
    act({
      change: { id: c.id, set: { icon: to } },
      run: () => send(`Change the icon of “${c.name}”`, "setCategoryIcon", c.id, to),
      text: `Icon changed for “${c.name}”`,
      undo: {
        change: { id: c.id, set: { icon: from } },
        run: () => send(`Change the icon of “${c.name}” back`, "setCategoryIcon", c.id, from),
      },
    });
  }

  function trash() {
    if (!target) return;
    const gone = new Set([target.id, ...subtree]);
    const branch = categories.filter((c) => gone.has(c.id));
    const id = target.id;
    close();
    // The open category is going to Trash: go back to the Library first, so the
    // server's answer reloads the Library rather than a category page that no
    // longer exists, which could leave you on it (Issue 98).
    const open = /^\/c\/([^/]+)/.exec(path)?.[1];
    if (open && gone.has(decodeURIComponent(open))) router.push("/");
    act({
      change: { hide: [...gone] },
      run: () => send(`Move the category “${target.name}” to Trash`, "trashCategory", id),
      text: `“${target.name}” moved to Trash`,
      undo: {
        change: { put: branch },
        run: () => send(`Bring back the category “${target.name}”`, "restoreCategory", id),
      },
    });
  }

  const targets = target && action === "move" ? moveTargets(target.id, categories) : [];
  const q = find.trim().toLowerCase();
  const shownTargets = targets.filter((n) =>
    n === null ? !q || "top level".includes(q) : n.path.toLowerCase().includes(q),
  );

  return (
    <ManageContext.Provider value={manage}>
      {children}

      <Dialog open={action === "rename"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (target) rename(target, name);
            }}
            className="flex flex-col gap-space-4"
          >
            <DialogHeader>
              <DialogTitle>Rename category</DialogTitle>
              <DialogDescription className="sr-only">
                Type a new name for “{target?.name}”.
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              aria-label="Name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setProblem(null);
              }}
            />
            {problem ? (
              <p role="alert" className="type-small text-danger">
                {problem}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim() || name.trim() === target?.name}>
                Rename
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={action === "move"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move “{target?.name}” to…</DialogTitle>
            <DialogDescription className="sr-only">
              Pick where this category goes. Places that would be more than 3 levels deep
              aren&apos;t listed.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Find a place"
            placeholder="Find a place"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <ul aria-label="Places" className="-mx-space-2 max-h-80 overflow-y-auto">
            {shownTargets.map((n) => (
              <li key={n?.category.id ?? "top"}>
                <button
                  type="button"
                  onClick={() => target && move(target, n?.category ?? null)}
                  className="type-control flex min-h-control-sm w-full items-center rounded-sm px-space-2 text-left hover:bg-surface-sunken"
                >
                  {n === null ? (
                    "Top level"
                  ) : (
                    <span className="truncate">
                      {n.depth > 1 ? (
                        <span className="text-ink-3">
                          {n.path.slice(0, -n.category.name.length)}
                        </span>
                      ) : null}
                      {n.category.name}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {!shownTargets.length ? (
              <li className="type-small px-space-2 text-ink-3">No place matches.</li>
            ) : null}
          </ul>
          {problem ? (
            <p role="alert" className="type-small text-danger">
              {problem}
            </p>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={action === "icon"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {justCreated ? `Choose an icon for “${target?.name}”` : "Change icon"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Search or browse the icons, pick one, then press Use this icon.
            </DialogDescription>
          </DialogHeader>
          <IconPicker value={icon} onChange={setIcon} recent={recentIcons} />
          {problem ? (
            <p role="alert" className="type-small text-danger">
              {problem}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              {justCreated ? "Skip" : "Cancel"}
            </Button>
            <Button
              disabled={icon === target?.icon}
              onClick={() => target && changeIcon(target, icon)}
            >
              Use this icon
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={action === "trash"} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move “{target?.name}” to Trash?</DialogTitle>
            <DialogDescription>
              {trashText(subtree.length, inbox)} You can undo this, or restore it from Trash later.
            </DialogDescription>
          </DialogHeader>
          {problem ? (
            <p role="alert" className="type-small text-danger">
              {problem}
            </p>
          ) : null}
          <DangerDialogFooter>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <DangerButton onClick={trash}>Move to Trash</DangerButton>
          </DangerDialogFooter>
        </DialogContent>
      </Dialog>
    </ManageContext.Provider>
  );
}

/** What else goes with a category to Trash, in words. */
function trashText(subcategories: number, inbox: number | null): string {
  const subs =
    subcategories === 0
      ? ""
      : subcategories === 1
        ? "Its 1 subcategory goes too. "
        : `Its ${subcategories} subcategories go too. `;
  const back =
    inbox === null
      ? "Counting bookmarks…"
      : inbox === 0
        ? "No bookmarks go back to the Inbox."
        : inbox === 1
          ? "1 bookmark goes back to the Inbox."
          : `${inbox} bookmarks go back to the Inbox.`;
  return subs + back;
}

export function useManage(): Manage {
  const m = useContext(ManageContext);
  if (!m) throw new Error("Category menus need a CategoryManager around them.");
  return m;
}

type MenuParts = {
  Item: typeof ContextMenuItem | typeof DropdownMenuItem;
  Separator: typeof ContextMenuSeparator | typeof DropdownMenuSeparator;
};

function Items({
  category: c,
  parts: { Item, Separator },
}: {
  category: LibraryCategory;
  parts: MenuParts;
}) {
  const m = useManage();
  return (
    <>
      <Item onSelect={() => m.pin(c)}>
        {c.pinned ? <PinOff /> : <Pin />}
        {c.pinned ? "Unpin" : "Pin"}
      </Item>
      <Item onSelect={() => m.start("icon", c)}>
        <Shapes />
        Change icon…
      </Item>
      <Item onSelect={() => m.start("rename", c)}>
        <Pencil />
        Rename…
      </Item>
      <Item onSelect={() => m.start("move", c)}>
        <FolderInput />
        Move to…
      </Item>
      <Separator />
      <Item variant="destructive" onSelect={() => m.start("trash", c)}>
        <Trash2 />
        Move to Trash…
      </Item>
    </>
  );
}

/** Right-click on a category (in the sidebar) opens its menu. */
export function CategoryContextMenu({
  category,
  children,
}: {
  category: LibraryCategory;
  children: ReactNode;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0 flex-1">{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <Items
          category={category}
          parts={{ Item: ContextMenuItem, Separator: ContextMenuSeparator }}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** The ⋯ button on an open category, for the phone and anyone who doesn't right-click. */
export function CategoryMoreButton({
  category,
  onSelectMany,
}: {
  category: LibraryCategory;
  /** Select many sits first in an open category's ⋯ (spec 1b). */
  onSelectMany?: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`More for ${category.name}`}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onSelectMany ? (
          <>
            <DropdownMenuItem onSelect={onSelectMany}>
              <SquareCheckBig />
              Select many
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <Items
          category={category}
          parts={{ Item: DropdownMenuItem, Separator: DropdownMenuSeparator }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
