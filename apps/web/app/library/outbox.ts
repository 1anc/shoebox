import type { ChangeAnswer, ChangeArgs, ChangeName } from "./change-list";

/**
 * Every change the owner makes goes through here (architecture pattern 14,
 * Issue #168), so none is lost without a word when the server doesn't answer:
 *
 * - Changes are sent one at a time, in order, each with its own id. One that
 *   gets no answer in 10 seconds is sent again; the server makes it only once.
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

/** What was picked and typed on the "+ New" box while its save was under way. */
export type Rest = { note: string; categoryIds: string[] };

export type Kept = {
  id: string;
  name: ChangeName;
  args: unknown[];
  /** In plain words, such as "Move “Rye loaf” to Trash". */
  label: string;
  madeAt: number;
  /** `asking`: waits for the owner to choose. */
  state: "sending" | "asking";
  /** Asking, but the server was cut off half-way, so it may have been saved. */
  unsure?: boolean;
  /** Asking because the server refused it, with this reason. */
  why?: string;
  rest?: Rest;
};

export type Snapshot = {
  /** How many changes have waited so long that the screen says so. */
  late: number;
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
  resuming: 0,
  asking: [],
  sending: 0,
  box: null,
};

/** What the server says. Null: no answer. */
export type Reply =
  | { state: "answered" | "done"; result: unknown }
  | { state: "running" | "stuck" | "called_off" | "newer" | "signed_out" }
  | null;

export type Wire = {
  post(change: Kept, age: number, signal: AbortSignal): Promise<Reply>;
  settle(id: string, signal: AbortSignal): Promise<Reply>;
};

export type Store = {
  /** Replaces what this page keeps for this person. */
  keep(owner: string, changes: Kept[]): void;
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
  answer?: (result: unknown) => void;
};

/** Never sent again or kept for later: nothing is lost if a deletion doesn't happen. */
const DELETES: ChangeName[] = ["deleteBookmarkForever", "deleteCategoryForever", "emptyTrash"];
/** These hold text the owner typed: a refusal keeps them too. */
const TYPED: ChangeName[] = ["setNote", "addToBookmark"];

/** Changes nothing that is on screen, so nothing needs loading after it. */
const QUIET: ChangeName[] = ["rememberCategorySort"];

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
  private busy = false;
  private wake: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = NOTHING;
  private wasLate = false;
  private stale = false;
  /** Whose changes these are, so someone else signing in never sees them. */
  private owner = "";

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
      this.enqueue({
        id: this.newId(),
        name,
        args,
        label,
        madeAt: now,
        state: "sending",
        since: now,
        settleOnly: false,
        resumed: false,
        answer: answer as (result: unknown) => void,
      });
    });
  }

  /**
   * The "+ New" box is open with this save: it shows how the save is doing
   * itself, so the notice leaves that one out. Null: the box closed. What was
   * on it and wasn't sent yet follows now.
   */
  setBox(clientSaveId: string | null) {
    const draft = this.box && !clientSaveId ? this.drafts.get(this.box) : undefined;
    if (this.box) this.drafts.delete(this.box);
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
    for (const c of again)
      this.enqueue({
        ...c,
        // The old id was called off for good. The time stays, so the change
        // still can't overwrite one made after it.
        id: this.newId(),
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

  /** Finds out what happened to changes this person left in a closed tab or app. */
  async adopt(owner: string) {
    this.owner = owner;
    const later = await this.store.adopt(owner, Date.now() - FRESH_MS, (left) => {
      const have = new Set([...this.jobs, ...this.asked].map((c) => c.id));
      for (const c of left) {
        if (have.has(c.id)) continue;
        if (c.state === "asking") this.asked.push(c);
        else this.enqueue({ ...c, since: Date.now(), settleOnly: true, resumed: false });
      }
      this.changed();
      return this.kept();
    });
    if (later) setTimeout(() => void this.adopt(owner), FRESH_MS);
  }

  /** The connection may be back: try at once instead of after the pause. */
  tryNow() {
    this.wake?.();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  read = () => this.snapshot;

  private enqueue(job: Job) {
    this.jobs.push(job);
    this.changed();
    // Look again when it turns late.
    setTimeout(() => this.changed(), LATE_MS + 50);
    void this.work();
  }

  private async work() {
    if (this.busy) return;
    this.busy = true;
    for (let job = this.jobs[0]; job; job = this.jobs[0]) await this.settle(job);
    this.busy = false;
  }

  /** Goes on until the server has said what became of this change. */
  private async settle(job: Job) {
    for (let tries = 0; ; tries++) {
      const asks = job.settleOnly || Date.now() - job.since > ASK_AFTER_MS;
      const reply = await this.attempt(job, asks);
      if (!reply) {
        // It may or may not have arrived. Deleting for good isn't tried twice.
        if (DELETES.includes(job.name)) job.settleOnly = true;
        await this.pause(PAUSES[Math.min(tries, PAUSES.length - 1)]!);
      } else if (reply.state === "running") {
        await this.pause(2000);
      } else {
        return this.done(job, reply);
      }
    }
  }

  private async attempt(job: Job, asks: boolean): Promise<Reply> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TRY_MS);
    // A request that ignores the signal must not hold up the rest either.
    const gaveUp = new Promise<null>((r) => stop.signal.addEventListener("abort", () => r(null)));
    const call = asks
      ? this.wire.settle(job.id, stop.signal)
      : this.wire.post(job, Date.now() - job.madeAt, stop.signal);
    const reply = await Promise.race([call.catch(() => null), gaveUp]);
    clearTimeout(timer);
    return reply;
  }

  private pause(ms: number) {
    return new Promise<void>((go) => {
      const end = () => {
        clearTimeout(timer);
        this.wake = null;
        go();
      };
      const timer = setTimeout(end, ms);
      this.wake = end;
    });
  }

  private done(job: Job, reply: NonNullable<Reply>) {
    this.jobs = this.jobs.filter((j) => j !== job);
    if (reply.state === "answered" || reply.state === "done") {
      const result = reply.result as { ok?: boolean; error?: string } | null;
      const error = result && "error" in result ? result.error : undefined;
      const inBox = isSave(job, this.box);
      const typed = TYPED.includes(job.name) || (job.name === "saveNew" && !inBox);
      if (error && typed) {
        this.ask(job, false, error);
      } else {
        if (!error) this.keepRest(job, result, inBox);
        if (job.answer) job.answer(result);
        else if (error) this.onSay(`Not saved: ${job.label}. ${error}`);
      }
      if (error) this.wasLate = false;
    } else if (reply.state === "newer") {
      const error = `Not saved: ${job.label}. It was changed again since.`;
      this.wasLate = false;
      if (job.answer) job.answer({ ok: false, error } satisfies Refusal);
      else this.onSay(error);
    } else if (DELETES.includes(job.name)) {
      // Cut off half-way, nobody knows how far it got.
      const error =
        reply.state === "stuck"
          ? `Shoebox was cut off during this: ${job.label}. Look in Trash to see what's left.`
          : `Not done: ${job.label}. Nothing was deleted.`;
      this.wasLate = false;
      if (job.answer) job.answer({ ok: false, error } satisfies Refusal);
      else this.onSay(error);
    } else {
      this.ask(job, reply.state === "stuck");
    }
    if (!QUIET.includes(job.name)) this.stale = true;
    // The last of several loads what all of them changed.
    if (this.stale && !this.jobs.length) {
      this.stale = false;
      this.onSaved();
    }
    this.changed();
  }

  /** Keeps the change for the owner to decide, and lets the screen go back. */
  private ask(job: Job, unsure = false, why?: string) {
    const { id, name, label, madeAt, rest } = job;
    let { args } = job;
    if (name === "setNote") {
      // The note was typed on: only its latest text is worth asking about.
      const older = this.asked.find((c) => c.name === name && c.args[0] === args[0]);
      if (older) args = [args[0], args[1], older.args[2]];
      this.asked = this.asked.filter((c) => c !== older);
    }
    this.wasLate = false;
    this.asked.push({ id, name, args, label, madeAt, rest, unsure, why, state: "asking" });
    job.answer?.({ ok: false, error: "" } satisfies Refusal);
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
      state: "asking",
    });
  }

  private sendRest(id: string, { note, categoryIds }: Rest) {
    if (note.trim() || categoryIds.length)
      void this.send(REST_LABEL, "addToBookmark", id, categoryIds, note);
  }

  private changed() {
    const now = Date.now();
    const late = this.jobs.filter((j) => now - j.since >= LATE_MS || j.resumed);
    if (late.length) this.wasLate = true;
    else if (this.wasLate && !this.jobs.length && !this.asked.length) {
      this.wasLate = false;
      this.onCaughtUp();
    }
    const elsewhere = (c: Kept) => this.box === null || !isSave(c, this.box);
    this.snapshot = {
      late: late.filter((j) => now - j.since >= LATE_MS && elsewhere(j)).length,
      resuming: late.filter((j) => j.resumed && elsewhere(j)).length,
      asking: this.asked.filter(elsewhere).map((c) => ({ ...c })),
      sending: this.jobs.length,
      box: this.boxState(now),
    };
    this.store.keep(this.owner, this.kept());
    for (const listener of this.listeners) listener();
  }

  private boxState(now: number): Snapshot["box"] {
    if (this.asked.some((c) => isSave(c, this.box))) return "asking";
    const job = this.jobs.find((c) => isSave(c, this.box));
    return job && now - job.since >= LATE_MS ? "late" : null;
  }

  private kept(): Kept[] {
    const drafts = [...this.drafts.values()].filter((d) => {
      const { note, categoryIds } = draftRest(d);
      return note.trim() || categoryIds.length;
    });
    return [...this.asked, ...this.jobs, ...drafts].map(
      ({ id, name, args, label, madeAt, state, unsure, why, rest }) => ({
        id,
        name,
        args,
        label,
        madeAt,
        state,
        unsure,
        why,
        rest,
      }),
    );
  }
}
