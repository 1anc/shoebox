import type { ChangeAnswer, ChangeArgs, ChangeName } from "./change-list";

/**
 * Every change the owner makes goes through here (architecture pattern 14,
 * Issue #168), so none is lost without a word when the server doesn't answer:
 *
 * - Each change has its own id. One that gets no answer in 10 seconds is sent
 *   again; the server makes it only once.
 * - Changes to different things are sent side by side, so one that hangs holds
 *   up nothing else. Changes to the same thing go one after the other.
 * - After 2 minutes, or once the app was closed, a change is no longer sent by
 *   itself: it is called off on the server, so it can't be made later on, and
 *   the owner is asked ("Save now" or "Don't save").
 * - Until it is settled a change is also kept in the browser's storage, so it
 *   survives a closed tab or an Android app that was swiped away.
 */

/** How long one try may take. */
export const TRY_MS = 10_000;
/** From when the screen says "Not saved yet". */
export const LATE_MS = 11_000;
/** After this long a change isn't sent again without asking. */
export const ASK_AFTER_MS = 120_000;
/** Between tries when the server can't be reached. */
const PAUSES = [1000, 2000, 4000, 5000];
/** A change this fresh may belong to a page that is only just starting. */
const FRESH_MS = 5000;

/** While changes are on their way, what others changed is loaded at most this often. */
const LOAD_MS = 1000;

/** What was picked and typed on the "+ New" box while its save was under way. */
export type Rest = { note: string; categoryIds: string[] };

export type Kept = {
  id: string;
  name: ChangeName;
  args: unknown[];
  /** In plain words, such as "Move “Rye loaf” to Trash". */
  label: string;
  madeAt: number;
  /** Who was signed in. Never shown to, or saved as, anyone else. */
  owner: string;
  /** `asking`: waits for the owner to choose. */
  state: "sending" | "asking";
  /** Asking, but the server was cut off half-way, so it may have been saved. */
  unsure?: boolean;
  /** Asking because the server refused it, with this reason. */
  why?: string;
  rest?: Rest;
  /** Ids it was sent with before, for Save now: one of those may still have arrived. */
  earlier?: string[];
  /** Ids of the changes this one is the Undo of. */
  undoes?: string[];
};

export type Snapshot = {
  /** How many changes have waited so long that the screen says so. */
  late: number;
  /** Everything that is late deletes something for good. */
  deleting: boolean;
  /** How many are being saved because the owner pressed Save now. */
  resuming: number;
  asking: Kept[];
  /** How many are on their way, late or not. */
  sending: number;
  /** How the save of the open "+ New" box is doing, when that needs saying. */
  box: "late" | "asking" | null;
};

export const NOTHING: Snapshot = {
  late: 0,
  deleting: false,
  resuming: 0,
  asking: [],
  sending: 0,
  box: null,
};

/** What the server says. Null: no answer. */
export type Reply =
  | {
      state: "answered" | "done";
      result: unknown;
      /** The server's clock once it was made. */
      now?: number;
      /** How many of several weren't changed, because they were changed again since. */
      left?: number;
    }
  | { state: "running" | "stuck" | "called_off" | "newer" | "signed_out" | "other_person" }
  | null;

export type Wire = {
  post(change: Kept, age: number, signal: AbortSignal): Promise<Reply>;
  /** Asks what became of a change with this id, and calls it off if it never arrived. */
  settle(id: string, owner: string, signal: AbortSignal): Promise<Reply>;
};

export type Store = {
  /** Replaces what this page keeps. */
  keep(changes: Kept[]): void;
  /**
   * Hands over what this person's pages that are gone left behind, in one step with keeping
   * it as this page's (`take` does that). Answers true when something was too
   * fresh to tell, so it is worth another look.
   */
  adopt(owner: string, freshAfter: number, take: (left: Kept[]) => Kept[]): Promise<boolean>;
};

type Refusal = { ok: false; error: string };
type Job = Kept & {
  /** When it was given to the server, for how long to go on trying. */
  since: number;
  /** Ask what happened to it, but don't send it (again). */
  settleOnly: boolean;
  resumed: boolean;
  /** On its way now, not waiting for an earlier change to the same thing. */
  going?: boolean;
  answer?: (result: unknown) => void;
};

/** Never sent again or kept for later: nothing is lost if a deletion doesn't happen. */
const DELETES: ChangeName[] = ["deleteBookmarkForever", "deleteCategoryForever", "emptyTrash"];
/** These hold text the owner typed: a refusal keeps them too. */
const TYPED: ChangeName[] = ["setNote", "addToBookmark", "saveNew"];

/** Changes nothing that is on screen, so nothing needs loading after it. */
const QUIET: ChangeName[] = ["rememberCategorySort"];

/** Changes to what is in Trash: Empty Trash waits for the ones before it, and they for it. */
const IN_TRASH: ChangeName[] = [
  ...DELETES,
  "trashBookmark",
  "trashMany",
  "trashCategory",
  "restoreBookmark",
  "restoreMany",
  "restoreCategory",
];
const RESTORES: ChangeName[] = ["restoreBookmark", "restoreMany", "restoreCategory"];
/** What is in which category goes with these, so they always go in order. */
const TREE: ChangeName[] = [
  "createCategory",
  "moveCategory",
  "trashCategory",
  "restoreCategory",
  "deleteCategoryForever",
];
/** Change the bookmarks in their first value; the rest only names a tag or category. */
const ON_BOOKMARKS: ChangeName[] = [
  "setBookmarkCategories",
  "addToCategories",
  "addToBookmark",
  "setNote",
  "addTag",
  "removeTag",
  "restoreTag",
  "tagMany",
  "undoTagMany",
  "undoAddToCategories",
];

function strings(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  return value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}
/** What a change changes, and what it only mentions. */
function touches({ name, args }: Kept): { changes: string[]; mentions: string[] } {
  if (name === "approveSuggestions" || name === "undoApprovals") {
    const links = args[1] as { bookmark_id: string; category_id: string | null }[];
    return {
      changes: [...strings(args[0]), ...links.map((l) => l.bookmark_id)],
      mentions: links.flatMap((l) => l.category_id ?? []),
    };
  }
  if (!ON_BOOKMARKS.includes(name)) return { changes: strings(args), mentions: [] };
  return { changes: strings(args[0]), mentions: strings(args.slice(1)) };
}
/** Whether one of these must wait for the other: the order matters. */
function sameThing(a: Kept, b: Kept): boolean {
  if ([a, b].some((c) => c.name === "emptyTrash"))
    return IN_TRASH.includes(a.name) && IN_TRASH.includes(b.name);
  if (TREE.includes(a.name) && TREE.includes(b.name)) return true;
  const [x, y] = [touches(a), touches(b)];
  const changed = new Set(y.changes);
  const mentioned = new Set(y.mentions);
  return (
    x.changes.some((id) => changed.has(id) || mentioned.has(id)) ||
    x.mentions.some((id) => changed.has(id))
  );
}

const REST_LABEL = "Add your note and categories";
const draftRest = (draft: Kept): Rest => ({
  categoryIds: draft.args[1] as string[],
  note: draft.args[2] as string,
});

/** The text the owner typed that a change holds, to show it when asking. */
export function typedText({ name, args, rest }: Kept): string {
  const text = name === "setNote" ? args[1] : name === "addToBookmark" ? args[2] : "";
  return name === "saveNew" ? [args[0], rest?.note].filter(Boolean).join("\n\n") : String(text);
}

const errorIn = (result: unknown) => (result as { error?: string } | null)?.error;
const wasMade = (reply: NonNullable<Reply>) =>
  (reply.state === "answered" || reply.state === "done") && !errorIn(reply.result);
/** The server can't say anything about a change right now. */
const NOT_NOW: NonNullable<Reply>["state"][] = ["signed_out", "other_person"];

/** Whether `next` is a note typed on from an older one: then the older one is in it. */
function grewFrom(next: Kept, older: Kept): boolean {
  if (next.name !== "setNote" || older.name !== "setNote") return false;
  if (next.args[0] !== older.args[0]) return false;
  const text = String(older.args[1]);
  return String(next.args[1]).includes(text) || next.args[2] === text;
}
/** Only what is kept, without what this page knows about sending it. */
function keptOf(c: Kept): Kept {
  const { id, name, args, label, madeAt, owner, state, unsure, why, rest, earlier, undoes } = c;
  return { id, name, args, label, madeAt, owner, state, unsure, why, rest, earlier, undoes };
}

const isSave = (c: Kept, clientSaveId: string | null) =>
  c.name === "saveNew" && c.args[1] === clientSaveId;

export class Outbox {
  private jobs: Job[] = [];
  private asked: Kept[] = [];
  /**
   * Notes and categories from an open "+ New" box whose bookmark is saved,
   * until they are sent. Asked about if the page closes first.
   */
  private drafts = new Map<string, Kept>();
  private box: string | null = null;
  /** Ends the pauses between tries. */
  private wakes = new Set<() => void>();
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = NOTHING;
  private wasLate = false;
  private loading: ReturnType<typeof setTimeout> | null = null;
  /** Whose changes these are, so someone else signing in never sees them. */
  private owner = "";
  /** While something is being sent: the ids it gets, and what it is the Undo of. */
  private sentIds: string[] | null = null;
  private undoes: string[] | undefined;
  /** The server's clock at the latest change it made: data loaded after this has it. */
  savedAt = 0;

  /** Called after an answer, to load what the server has now. */
  onSaved: () => void = () => {};
  /** Says something that no screen is waiting for. */
  onSay: (text: string) => void = () => {};
  /** Everything that was late, or asked about, has been saved after all. */
  onCaughtUp: () => void = () => {};

  constructor(
    private wire: Wire,
    private store: Store,
    private newId: () => string = () => crypto.randomUUID(),
  ) {}

  /**
   * Sends a change. The promise answers what the server action answers. When
   * the change couldn't be saved it answers `ok: false`: the screen goes back,
   * and an empty `error` means the owner is already being told.
   */
  send<N extends ChangeName>(
    label: string,
    name: N,
    ...args: ChangeArgs<N>
  ): Promise<ChangeAnswer<N> | Refusal> {
    return new Promise((answer) => {
      const now = Date.now();
      const id = this.newId();
      const undoes = this.undoes;
      this.sentIds?.push(id);
      // The Undo of something that was never made has nothing left to do.
      if (undoes && this.neverMade(undoes)) return answer({ ok: true } as ChangeAnswer<N>);
      this.enqueue({
        id,
        undoes,
        name,
        args,
        label,
        madeAt: now,
        owner: this.owner,
        state: "sending",
        since: now,
        settleOnly: false,
        resumed: false,
        answer: answer as (result: unknown) => void,
      });
    });
  }

  /**
   * Runs something that sends changes, and answers their ids too. `undoes`: it
   * is the Undo of these. Then nobody is asked about a change that was undone.
   */
  track<T>(run: (undoes: string[]) => T, undoes?: string[]): { answer: T; ids: string[] } {
    const ids: string[] = [];
    this.sentIds = ids;
    this.undoes = undoes?.length ? undoes : undefined;
    try {
      return { answer: run(undoes ?? []), ids };
    } finally {
      // Whatever is sent later has nothing to do with this.
      this.sentIds = null;
      this.undoes = undefined;
    }
  }

  private neverMade(ids: string[]): boolean {
    const asked = this.asked.filter((c) => ids.includes(c.id) && !c.unsure && !c.why);
    if (asked.length < ids.length) return false;
    this.asked = this.asked.filter((c) => !asked.includes(c));
    this.changed();
    return true;
  }

  /**
   * The "+ New" box is open with this save: it shows how the save is doing
   * itself, so the notice leaves that one out. Null: the box closed. What was
   * on it and wasn't sent yet follows now.
   */
  setBox(clientSaveId: string | null) {
    const draft = this.box && !clientSaveId ? this.drafts.get(this.box) : undefined;
    if (this.box) this.drafts.delete(this.box);
    // Emptied by the owner after a refusal: nothing left to ask about.
    if (!clientSaveId)
      this.asked = this.asked.filter((c) => !isSave(c, this.box) || typedText(c).trim());
    this.box = clientSaveId;
    this.changed();
    if (draft) this.sendRest(draft.args[0] as string, draftRest(draft));
  }

  /** Keeps what is on the "+ New" box with its save, until that is settled. */
  attach(clientSaveId: string, text: string, rest: Rest) {
    const save = [...this.jobs, ...this.asked].find((c) => isSave(c, clientSaveId));
    if (save) {
      save.rest = rest;
      if (save.state === "asking") save.args = [text, clientSaveId];
    }
    const draft = this.drafts.get(clientSaveId);
    if (draft) draft.args = [draft.args[0], rest.categoryIds, rest.note];
    if (save || draft) this.changed();
  }

  /** The box has sent its note and categories, or is saving again: nothing left to keep for it. */
  forget(clientSaveId: string) {
    this.drafts.delete(clientSaveId);
    this.asked = this.asked.filter((c) => !isSave(c, clientSaveId));
    this.changed();
  }

  /** Save now: sends changes the owner was asked about. */
  saveNow(ids: string[]) {
    const again = this.asked.filter((c) => ids.includes(c.id));
    this.asked = this.asked.filter((c) => !ids.includes(c.id));
    const now = Date.now();
    const newIds = new Map(again.map((c) => [c.id, this.newId()]));
    // An Undo of one of these goes on being the Undo of it.
    const follow = (c: Kept) => {
      if (!c.undoes?.some((id) => newIds.has(id))) return;
      const next = (id: string) => newIds.get(id) ?? id;
      c.undoes = c.undoes.map(next);
      c.args = c.args.map((arg) => (typeof arg === "string" ? next(arg) : arg));
    };
    [...this.jobs, ...this.asked, ...again].forEach(follow);
    for (const c of again)
      this.enqueue({
        ...c,
        // The old id was called off for good. The time stays, so the change
        // still can't overwrite one made after it.
        id: newIds.get(c.id)!,
        earlier: [...(c.earlier ?? []), c.id],
        state: "sending",
        unsure: undefined,
        why: undefined,
        since: now,
        settleOnly: false,
        resumed: true,
      });
  }

  /** Don't save. Answers what was dropped, for Undo (`putBack`). */
  drop(ids: string[]): Kept[] {
    const gone = this.asked.filter((c) => ids.includes(c.id));
    this.asked = this.asked.filter((c) => !ids.includes(c.id));
    this.changed();
    return gone;
  }
  putBack(changes: Kept[]) {
    this.asked = [...changes, ...this.asked];
    this.changed();
  }

  /**
   * Finds out what happened to changes this person left in a closed tab or
   * app. Without an owner (who is signed in isn't known) nothing changes.
   */
  async adopt(owner = this.owner) {
    if (owner && !this.owner)
      for (const c of [...this.jobs, ...this.asked, ...this.drafts.values()]) c.owner ||= owner;
    if (owner) this.owner = owner;
    this.changed();
    const later = await this.store.adopt(this.owner, Date.now() - FRESH_MS, (left) => {
      const have = new Set([...this.jobs, ...this.asked].map((c) => c.id));
      for (const c of left) {
        if (have.has(c.id)) continue;
        if (c.state === "asking") this.asked.push(c);
        else this.enqueue({ ...c, since: Date.now(), settleOnly: true, resumed: false });
      }
      this.changed();
      return this.kept();
    });
    if (later) setTimeout(() => void this.adopt(), FRESH_MS);
  }

  /** The connection may be back: try at once instead of after the pause. */
  tryNow() {
    for (const wake of [...this.wakes]) wake();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  read = () => this.snapshot;

  private enqueue(job: Job) {
    // Never delete for good what the owner still wants back.
    const wanted =
      DELETES.includes(job.name) &&
      !job.settleOnly &&
      this.asked.find(
        (c) => c.owner === job.owner && RESTORES.includes(c.name) && sameThing(c, job),
      );
    if (wanted) return this.refuseDelete(job, wanted);
    this.jobs.push(job);
    this.changed();
    // Look again when it turns late.
    setTimeout(() => this.changed(), LATE_MS + 50);
    this.start();
  }

  /** Sends every change that isn't waiting for an earlier one to the same thing. */
  private start() {
    this.jobs.forEach((job, at) => {
      if (job.going || this.jobs.slice(0, at).some((earlier) => sameThing(earlier, job))) return;
      job.going = true;
      void this.settle(job);
    });
  }

  /** Goes on until the server has said what became of this change. */
  private async settle(job: Job) {
    for (let tries = 0; ; tries++) {
      const before = job.earlier?.[0];
      const asks = job.settleOnly || Date.now() - job.since > ASK_AFTER_MS;
      const reply = await this.attempt(job, before ?? (asks ? job.id : null));
      if (!reply) {
        // It may or may not have arrived. Deleting for good isn't tried twice.
        if (DELETES.includes(job.name)) job.settleOnly = true;
        await this.pause(PAUSES[Math.min(tries, PAUSES.length - 1)]!);
      } else if (reply.state === "running") {
        await this.pause(2000);
      } else if (before && !wasMade(reply) && !NOT_NOW.includes(reply.state)) {
        // That copy wasn't made (or nobody knows), and can't be any more.
        job.earlier = job.earlier!.slice(1);
      } else {
        return this.done(job, reply);
      }
    }
  }

  private async attempt(job: Job, askAbout: string | null): Promise<Reply> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TRY_MS);
    // A request that ignores the signal must not hold up the rest either.
    const gaveUp = new Promise<null>((r) => stop.signal.addEventListener("abort", () => r(null)));
    const call = askAbout
      ? this.wire.settle(askAbout, job.owner, stop.signal)
      : this.wire.post(job, Date.now() - job.madeAt, stop.signal);
    const reply = await Promise.race([call.catch(() => null), gaveUp]);
    clearTimeout(timer);
    return reply;
  }

  private pause(ms: number) {
    return new Promise<void>((go) => {
      const end = () => {
        clearTimeout(timer);
        this.wakes.delete(end);
        go();
      };
      const timer = setTimeout(end, ms);
      this.wakes.add(end);
    });
  }

  private done(job: Job, reply: NonNullable<Reply>) {
    this.jobs = this.jobs.filter((j) => j !== job);
    const undo = this.jobs.find((j) => j.undoes?.includes(job.id));
    if (undo && !wasMade(reply) && !NOT_NOW.includes(reply.state)) {
      // Undone already, so there is nothing to ask or say about it.
      job.answer?.({ ok: false, error: "" } satisfies Refusal);
      if (reply.state === "called_off") {
        this.jobs = this.jobs.filter((j) => j !== undo);
        undo.answer?.({ ok: true });
      }
    } else if (reply.state === "answered" || reply.state === "done") {
      this.savedAt = Math.max(this.savedAt, reply.now ?? 0);
      const error = errorIn(reply.result);
      const inBox = isSave(job, this.box);
      if (error && RESTORES.includes(job.name)) this.keepInTrash(job);
      if (error && TYPED.includes(job.name)) {
        // An open "+ New" box says why itself.
        this.ask(job, { why: error }, inBox ? error : "");
      } else {
        if (!error) {
          this.keepRest(job, reply.result, inBox);
          this.forgetOlderNote(job);
        }
        if (job.answer) job.answer(reply.result);
        else if (error) this.onSay(`Not saved: ${job.label}. ${error}`);
        if (reply.left)
          this.onSay(
            `${job.label}: ${reply.left} changed again since, so ${reply.left === 1 ? "that one stays" : "those stay"} as they are now.`,
          );
      }
      if (error) this.wasLate = false;
    } else if (reply.state === "newer") {
      if (RESTORES.includes(job.name)) this.keepInTrash(job);
      this.refuse(job, `Not saved: ${job.label}. It was changed again since.`);
    } else if (reply.state === "other_person") {
      // Kept for the person who made it, for when they are back.
      this.ask(job, {}, `Not saved: ${job.label}. Someone else is signed in now.`);
    } else if (DELETES.includes(job.name)) {
      // Cut off half-way, nobody knows how far it got.
      this.refuse(
        job,
        reply.state === "stuck"
          ? `Shoebox was cut off during this: ${job.label}. Look in Trash to see what's left.`
          : reply.state === "signed_out"
            ? `You're signed out, so Shoebox can't tell whether this was done: ${job.label}. Sign in and look in Trash.`
            : `Not done: ${job.label}. Nothing was deleted.`,
      );
    } else {
      this.ask(job, {
        unsure: reply.state === "stuck",
        why:
          reply.state === "signed_out"
            ? "You're signed out. Sign in again, then save it."
            : undefined,
      });
    }
    this.start();
    if (!QUIET.includes(job.name)) this.load();
    this.changed();
  }

  /** Loads what the server has now: at once after the last change, soon while others are on their way. */
  private load() {
    if (this.jobs.length) {
      this.loading ??= setTimeout(() => this.loadNow(), LOAD_MS);
    } else this.loadNow();
  }
  private loadNow() {
    if (this.loading) clearTimeout(this.loading);
    this.loading = null;
    this.onSaved();
  }

  /** A restore wasn't made: deletions that waited for it would delete what the owner wants back. */
  private keepInTrash(restore: Kept) {
    const waiting = this.jobs.filter(
      (j) =>
        !j.going && j.owner === restore.owner && DELETES.includes(j.name) && sameThing(restore, j),
    );
    this.jobs = this.jobs.filter((j) => !waiting.includes(j));
    for (const job of waiting) this.refuseDelete(job, restore);
  }
  private refuseDelete(job: Job, restore: Kept) {
    this.refuse(
      job,
      `Not done: ${job.label}. Nothing was deleted, because this wasn't saved: ${restore.label}.`,
    );
  }

  private refuse(job: Job, error: string) {
    this.wasLate = false;
    if (job.answer) job.answer({ ok: false, error } satisfies Refusal);
    else this.onSay(error);
  }

  /** A saved note that was typed on from one still asked about: that one is in it. */
  private forgetOlderNote(saved: Job) {
    this.asked = this.asked.filter((c) => !grewFrom(saved, c));
  }

  /** Keeps the change for the owner to decide, and lets the screen go back. */
  private ask(job: Job, how: Pick<Kept, "unsure" | "why">, error = "") {
    const { name, args } = job;
    const kept: Kept = { ...keptOf(job), ...how, state: "asking" };
    // The note was typed on: only its latest text is worth asking about.
    const older = this.asked.find((c) => grewFrom(job, c));
    if (older) {
      kept.args = [args[0], args[1], older.args[2]];
      this.asked = this.asked.filter((c) => c !== older);
    }
    this.wasLate = false;
    this.asked.push(kept);
    if (RESTORES.includes(name)) this.keepInTrash(job);
    job.answer?.({ ok: false, error } satisfies Refusal);
    // What needs a category that isn't there yet can't be saved without it.
    if (name === "createCategory" && args[2])
      for (const next of this.jobs.filter(
        (j) => !j.going && strings(j.args).includes(args[2] as string),
      )) {
        this.jobs = this.jobs.filter((j) => j !== next);
        this.ask(next, {});
      }
  }

  /**
   * A "+ New" save went through: its note and categories follow. While the box
   * is open they may still change, so they are only kept until it sends them.
   */
  private keepRest(job: Job, result: unknown, inBox: boolean) {
    const id = (result as { id?: unknown } | null)?.id;
    if (job.name !== "saveNew" || typeof id !== "string") return;
    const rest = job.rest ?? { note: "", categoryIds: [] };
    if (!inBox) return this.sendRest(id, rest);
    this.drafts.set(job.args[1] as string, {
      id: this.newId(),
      name: "addToBookmark",
      args: [id, rest.categoryIds, rest.note],
      label: REST_LABEL,
      madeAt: job.madeAt,
      owner: job.owner,
      state: "asking",
    });
  }

  private sendRest(id: string, { note, categoryIds }: Rest) {
    if (note.trim() || categoryIds.length)
      void this.send(REST_LABEL, "addToBookmark", id, categoryIds, note);
  }

  private changed() {
    const now = Date.now();
    const isLate = (j: Job) => now - j.since >= LATE_MS;
    if (this.jobs.some((j) => isLate(j) || j.resumed)) this.wasLate = true;
    else if (this.wasLate && !this.jobs.length && !this.asked.length) {
      this.wasLate = false;
      this.onCaughtUp();
    }
    const here = (c: Kept) => c.owner === this.owner && (!this.box || !isSave(c, this.box));
    const late = this.jobs.filter((j) => isLate(j) && here(j));
    this.snapshot = {
      late: late.length,
      deleting: late.length > 0 && late.every((j) => DELETES.includes(j.name)),
      resuming: this.jobs.filter((j) => j.resumed && here(j)).length,
      asking: this.asked.filter(here).map((c) => ({ ...c })),
      sending: this.jobs.length,
      box: this.boxState(isLate),
    };
    this.store.keep(this.kept());
    for (const listener of this.listeners) listener();
  }

  private boxState(isLate: (job: Job) => boolean): Snapshot["box"] {
    // The box shows a reason itself.
    if (this.asked.some((c) => isSave(c, this.box) && !c.why)) return "asking";
    return this.jobs.some((j) => isSave(j, this.box) && isLate(j)) ? "late" : null;
  }

  private kept(): Kept[] {
    const drafts = [...this.drafts.values()].filter((d) => {
      const { note, categoryIds } = draftRest(d);
      return note.trim() || categoryIds.length;
    });
    return [...this.asked, ...this.jobs, ...drafts].map(keptOf);
  }
}
