"use client";

import { ArrowUpRight, Check, Info, MoreHorizontal, Plus, Trash2 } from "lucide-react";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@shoebox/ui/components/popover";
import { Textarea } from "@shoebox/ui/components/textarea";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { CategoryAddChip, CategoryChip } from "@shoebox/ui/shoebox/category-chip";
import { categoryIcon } from "./category-icon";
import { CategoryPickerDialog } from "./category-picker-dialog";
import { useFrame } from "./frame";
import type { Rest } from "./outbox";
import { send } from "./outbox-browser";
import { loadSaveSheet, type SheetState, type SheetSuggestion } from "./save-sheet-actions";
import type { LibraryCategory } from "./types";
import { useTell, useUndo } from "./undo";

/** How often, and for how long, the sheet looks for details and suggestions. */
const LOOK_EVERY_MS = 1000;
const LOOK_FOR_MS = 30_000;
/** The note is kept this long after typing stops. */
const NOTE_AFTER_MS = 800;

/**
 * The save sheet after "+ New" saves a link (spec 2.1, design-decisions
 * 140-new): the bookmark is already saved, and the sheet stays open for
 * categories and a note. The AI's category suggestions arrive a few seconds
 * later inside the Categories row (spec 4.4): press one to add it, × to skip
 * it. Ones left alone wait in Review.
 */
export function SaveSheet({
  bookmarkId,
  typed,
  already = false,
  onOpenIt,
  onClose,
  onFilled,
  onSentRest,
  waiting: late = null,
  editing,
  onPicked,
  onTrashed,
}: {
  /** The bookmark went to Trash from the ⋯ menu. */
  onTrashed?: (id: string) => void;
  /** The categories ticked by hand, each time they change, so the list row can show them. */
  onPicked?: (ids: string[]) => void;
  /** Before Save: the top is the box to type in, and the button saves (all fields show from the start). */
  editing?: {
    text: string;
    onText: (text: string) => void;
    onSave: () => void;
    error: string | null;
  };
  /** Null while the save is still on its way: the sheet shows at once (pattern 14). */
  bookmarkId: string | null;
  /** What was typed in the box, shown until the real title arrives. */
  typed: string;
  /** The link was saved before: the sheet shows that bookmark (spec 2.1, SAVE-4). */
  already?: boolean;
  onOpenIt: () => void;
  onClose: () => void;
  /** What was picked and typed before the bookmark was known, each time it changes. */
  onFilled?: (rest: Rest) => void;
  /** The sheet has sent that itself. */
  onSentRest?: () => void;
  /** The save is late, or wasn't made and the button tries it again (Issue #168). */
  waiting?: "late" | "asking" | null;
}) {
  const { categories } = useFrame();
  const say = useUndo();
  const tell = useTell();
  const [sheet, setSheet] = useState<SheetState | null>(null);
  // Suggestions decided here, hidden at once while the server catches up.
  const [decided, setDecided] = useState<Set<string>>(new Set());
  // Existing categories added from a suggestion, shown before the server has them.
  const [approved, setApproved] = useState<string[]>([]);
  // New categories added from a suggestion, by suggestion id, until they exist.
  const [made, setMade] = useState<SheetSuggestion[]>([]);
  // Once the owner changes categories by hand, this list is what they want.
  const [own, setOwn] = useState<string[] | null>(null);
  // Ticked before the bookmark and its categories are known: only ever added
  // to what it has (a link saved before keeps its categories, product rule 2).
  const [queued, setQueued] = useState<string[]>([]);
  const [note, setNoteText] = useState<string | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const savedNoteRef = useRef("");
  const typedNoteRef = useRef<string | null>(null);
  const keepRef = useRef<() => Promise<void>>(async () => {});
  // Set once what was picked before the bookmark was known has been sent.
  const flushedRef = useRef(false);

  useEffect(() => {
    if (!bookmarkId) return;
    const id = bookmarkId;
    let stop = false;
    const started = Date.now();
    async function look() {
      const next = await loadSaveSheet(id).catch(() => null);
      if (stop) return;
      if (next) {
        setSheet(next);
        if (typedNoteRef.current === null) savedNoteRef.current = next.note;
      }
      if (next && !next.waiting && Date.now() - started > LOOK_EVERY_MS) return;
      if (Date.now() - started < LOOK_FOR_MS) setTimeout(() => void look(), LOOK_EVERY_MS);
    }
    void look();
    return () => {
      stop = true;
    };
  }, [bookmarkId]);

  const title = sheet?.title || firstLine(typed);
  const server = sheet?.categoryIds ?? [];
  const current = own ?? [...new Set([...server, ...approved, ...queued])];
  const byId = new Map(categories.map((c) => [c.id, c]));
  // A new category made from a suggestion shows by its name until it is in the list.
  const madeShown = made.filter(
    (m) => !current.some((id) => byId.get(id)?.name.toLowerCase() === m.newName?.toLowerCase()),
  );
  const waiting = (sheet?.suggestions ?? []).filter(
    (s) => !decided.has(s.id) && !(s.categoryId && current.includes(s.categoryId)),
  );

  function failed(error: string, undo: () => void) {
    undo();
    tell(error, setProblem);
  }

  const nameOf = (s: SheetSuggestion) => s.newName ?? byId.get(s.categoryId ?? "")?.name ?? "";

  const linkOf = (s: SheetSuggestion) =>
    bookmarkId ? [{ bookmark_id: bookmarkId, category_id: s.categoryId }] : [];

  async function add(s: SheetSuggestion) {
    setProblem(null);
    setDecided((d) => new Set(d).add(s.id));
    if (s.categoryId) {
      const id = s.categoryId;
      if (own) setOwn([...own, id]);
      else setApproved((a) => [...a, id]);
    } else setMade((m) => [...m, s]);
    const done = await send(`Add “${nameOf(s)}”`, "approveSuggestions", [s.id], linkOf(s));
    if (!done.ok)
      failed(done.error, () => {
        setDecided((d) => without(d, s.id));
        setApproved((a) => a.filter((id) => id !== s.categoryId));
        setOwn((o) => o?.filter((id) => id !== s.categoryId) ?? null);
        setMade((m) => m.filter((x) => x.id !== s.id));
      });
    else if (bookmarkId) void loadSaveSheet(bookmarkId).then((next) => next && setSheet(next));
  }

  async function skip(s: SheetSuggestion) {
    setProblem(null);
    setDecided((d) => new Set(d).add(s.id));
    const done = await send(`Skip “${nameOf(s)}”`, "skipSuggestions", [s.id]);
    if (!done.ok) failed(done.error, () => setDecided((d) => without(d, s.id)));
  }

  async function change(ids: string[], before: string[] | null = own) {
    setProblem(null);
    onPicked?.(ids);
    // Still saving, or its categories not known yet: kept to add once they are.
    if (!flushedRef.current) return setQueued(ids);
    setOwn(ids);
    if (!bookmarkId) return;
    const done = await send(
      `Change the categories of “${title}”`,
      "setBookmarkCategories",
      bookmarkId,
      ids,
      current,
    );
    if (!done.ok) failed(done.error, () => setOwn(before));
  }

  async function unmake(m: SheetSuggestion) {
    setMade((list) => list.filter((x) => x.id !== m.id));
    const done = await send(`Take “${nameOf(m)}” off`, "undoApprovals", [m.id], linkOf(m));
    if (!done.ok) failed(done.error, () => setMade((list) => [...list, m]));
  }

  // The note is kept a moment after typing stops, and when the sheet closes
  // in any way (Done, Open it, Escape), so nothing typed is lost (spec 2.1).
  useEffect(() => {
    keepRef.current = async () => {
      const text = typedNoteRef.current;
      if (!bookmarkId || !flushedRef.current) return;
      if (text === null || text === savedNoteRef.current) return;
      const before = savedNoteRef.current;
      savedNoteRef.current = text;
      const done = await send(`Note on “${title}”`, "setNote", bookmarkId, text, before);
      // The outbox keeps the text and says so; the server still has the old one.
      if (!done.ok && savedNoteRef.current === text) savedNoteRef.current = before;
    };
  }, [bookmarkId, title]);
  // An Android app that goes to the background may never come back.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void keepRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  useEffect(() => {
    typedNoteRef.current = note;
    if (note === null) return;
    const wait = setTimeout(() => void keepRef.current(), NOTE_AFTER_MS);
    return () => clearTimeout(wait);
  }, [note]);
  // Picked or typed before the bookmark and its categories were known: added
  // (never replacing anything) once they are, so what shows is what it has.
  const queuedRef = useRef(queued);
  const sentRestRef = useRef(onSentRest);
  const filledRef = useRef(onFilled);
  useEffect(() => {
    queuedRef.current = queued;
    sentRestRef.current = onSentRest;
    filledRef.current = onFilled;
  });
  useEffect(() => {
    if (!flushedRef.current) filledRef.current?.({ note: note ?? "", categoryIds: queued });
  }, [note, queued]);
  useEffect(() => {
    if (!bookmarkId || !sheet || flushedRef.current) return;
    flushedRef.current = true;
    const id = bookmarkId;
    const picked = queuedRef.current;
    const typedNote = typedNoteRef.current?.trim() ? typedNoteRef.current : "";
    const before = sheet.note;
    if (!picked.length && !typedNote) return;
    // Shown as its own until the server's list has them.
    setApproved((a) => [...new Set([...a, ...picked])]);
    setQueued([]);
    if (typedNote) {
      const joined = joinNotes(before, typedNote);
      savedNoteRef.current = joined;
      setNoteText(joined);
    }
    void send("Add your note and categories", "addToBookmark", id, picked, typedNote);
    sentRestRef.current?.();
  }, [bookmarkId, sheet]);
  useEffect(() => () => void keepRef.current(), []);

  async function toTrash() {
    if (!bookmarkId) return;
    onClose();
    onTrashed?.(bookmarkId);
    const done = await send(`Move “${title}” to Trash`, "trashBookmark", bookmarkId);
    if (!done.ok) return say({ text: done.error, problem: true });
    say({
      text: "Moved to Trash",
      back: () => send(`Bring back “${title}” from Trash`, "restoreBookmark", bookmarkId),
    });
  }

  return (
    <div className="flex flex-col gap-space-4">
      <DialogHeader className="text-left">
        <DialogTitle className="flex items-center gap-space-2">
          New
          {/* Help sits behind an ⓘ (the owner's rule), so the box doesn't
              change height when Save swaps the line below for a status. */}
          <Popover>
            <PopoverTrigger
              aria-label="About this box"
              className="relative text-ink-3 after:absolute after:-inset-space-3"
            >
              <Icon icon={Info} size="sm" />
            </PopoverTrigger>
            <PopoverContent className="type-small font-normal">
              A link becomes a bookmark. Text becomes a note. Both: the link is saved and the text
              is its note. Categories and the note can be filled in before or after Save.
            </PopoverContent>
          </Popover>
        </DialogTitle>
        {/* One line, the same height in every state (longer only when the save is late). */}
        <DialogDescription
          role="status"
          className={cn(
            "flex min-h-lh items-center gap-space-1 font-medium",
            bookmarkId && !already ? "text-success" : "text-ink-2",
          )}
        >
          {editing ? (
            late === "asking" ? (
              "Not saved. Your text is still here."
            ) : (
              <span className="sr-only">Not saved yet</span>
            )
          ) : bookmarkId === null ? (
            late === "late" ? (
              "Not saved yet. Trying again…"
            ) : (
              "Saving…"
            )
          ) : (
            <>
              <Icon icon={Check} size="sm" />
              {already ? "Already in your library" : "Saved to library"}
            </>
          )}
        </DialogDescription>
      </DialogHeader>
      {/* Less-used actions stay out of the way, left of the dialog's ×
          (the owner: no big buttons for something just saved). */}
      <div className={editing ? "hidden" : "absolute top-space-3 right-12"}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={!bookmarkId}
              onSelect={() => {
                void keepRef.current();
                onOpenIt();
              }}
            >
              <ArrowUpRight />
              Open it
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={!bookmarkId}
              onSelect={() => void toTrash()}
            >
              <Trash2 />
              Move to Trash
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {editing ? (
        <div className="flex flex-col gap-space-2">
          <Textarea
            aria-label="Link or note"
            placeholder="Paste a link or start writing"
            className="h-16 resize-none"
            rows={2}
            value={editing.text}
            onChange={(e) => editing.onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) editing.onSave();
            }}
            aria-invalid={editing.error ? true : undefined}
            autoFocus
          />
          {editing.error ? (
            <p role="alert" className="type-small text-destructive">
              {editing.error}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex h-16 flex-col justify-center overflow-hidden rounded-md border border-line px-space-3 py-space-2">
          <p
            className={cn(
              "type-title",
              sheet?.siteName || hostOf(typed) ? "truncate" : "line-clamp-2 wrap-anywhere",
            )}
          >
            {title}
          </p>
          {sheet?.siteName || hostOf(typed) ? (
            <p className="type-small truncate text-ink-2">{sheet?.siteName || hostOf(typed)}</p>
          ) : null}
        </div>
      )}

      <section aria-labelledby="sheet-categories" className="flex flex-col gap-space-2">
        <h3
          id="sheet-categories"
          className="type-label flex items-center gap-space-1 tracking-wide text-ink-3 uppercase"
        >
          Categories
          {waiting.length ? (
            <Popover>
              <PopoverTrigger
                aria-label="About suggested categories"
                className="relative text-ai after:absolute after:-inset-space-3"
              >
                <Icon icon={Info} size="xs" />
              </PopoverTrigger>
              <PopoverContent className="type-small normal-case tracking-normal">
                Amber chips are suggestions. Press one to add it, or × to skip it. A folder with a
                plus is a new category, made when you add it. Ones you leave wait in Review.
              </PopoverContent>
            </Popover>
          ) : null}
        </h3>
        <ul aria-label="Categories" className="flex flex-wrap gap-space-2 *:max-w-full">
          {current.flatMap((id) => {
            const c = byId.get(id);
            if (!c) return [];
            return (
              <li key={id}>
                <CategoryChip
                  label={pathOf(c, byId)}
                  icon={categoryIcon(c.icon)}
                  onRemove={() => void change(current.filter((x) => x !== id))}
                />
              </li>
            );
          })}
          {madeShown.map((m) => (
            <li key={m.id}>
              <CategoryChip label={m.newName ?? ""} onRemove={() => void unmake(m)} />
            </li>
          ))}
          {waiting.map((s) => {
            const c = s.categoryId ? byId.get(s.categoryId) : undefined;
            if (s.categoryId && !c) return null;
            return (
              <li key={s.id}>
                <CategoryChip
                  label={c ? pathOf(c, byId) : (s.newName ?? "")}
                  icon={c ? categoryIcon(c.icon) : undefined}
                  suggestion={c ? "existing" : "new"}
                  onAdd={() => void add(s)}
                  onRemove={() => void skip(s)}
                />
              </li>
            );
          })}
          <li>
            <CategoryAddChip label="Choose" icon={Plus} onClick={() => setPicking(current)} />
          </li>
        </ul>
        {problem ? (
          <p role="alert" className="type-small text-danger">
            {problem}
          </p>
        ) : null}
      </section>

      <label className="flex flex-col gap-space-2">
        <span className="type-label tracking-wide text-ink-3 uppercase">Note</span>
        <Textarea
          rows={2}
          placeholder="Add a note"
          value={note ?? sheet?.note ?? ""}
          onChange={(e) => setNoteText(e.target.value)}
        />
      </label>

      <DialogFooter className="flex-row justify-end">
        {/* One button that turns from Save into Done, so keyboard focus stays on it. */}
        <Button
          disabled={editing ? !editing.text.trim() : false}
          onClick={(e) => {
            if (editing) return editing.onSave();
            // The second click of a double-click on Save shouldn't also press Done.
            if (e.detail > 1) return;
            void keepRef.current();
            onClose();
          }}
        >
          {!editing ? (late ? "Close" : "Done") : late === "asking" ? "Save now" : "Save"}
        </Button>
      </DialogFooter>

      <CategoryPickerDialog
        open={picking !== null}
        bookmarkId={bookmarkId}
        title={sheet && !sheet.waiting ? title : null}
        offered={waiting.flatMap((s) => s.categoryId ?? [])}
        categories={categories}
        picked={picking ?? []}
        onPickedChange={setPicking}
        onClose={() => {
          const ids = picking ?? current;
          setPicking(null);
          const same = ids.length === current.length && ids.every((id) => current.includes(id));
          if (!same) void change(ids);
        }}
      />
    </div>
  );
}

function without(set: Set<string>, id: string) {
  const next = new Set(set);
  next.delete(id);
  return next;
}

/** "Food › Baking": the category under its parents. */
function pathOf(c: LibraryCategory, byId: Map<string, LibraryCategory>): string {
  const names = [c.name];
  let parent = c.parent_id ? byId.get(c.parent_id) : undefined;
  while (parent && names.length < 4) {
    names.unshift(parent.name);
    parent = parent.parent_id ? byId.get(parent.parent_id) : undefined;
  }
  return names.join(" › ");
}

function firstLine(text: string) {
  return text.trim().split("\n")[0] ?? "";
}

function hostOf(text: string) {
  const match = /https?:\/\/[^\s]+/.exec(text);
  if (!match) return null;
  try {
    return new URL(match[0]).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A note with more added after it, a blank line between, as the server keeps it. */
function joinNotes(before: string, more: string): string {
  return before.trim() ? `${before.trimEnd()}\n\n${more.trim()}` : more.trim();
}
