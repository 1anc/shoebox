import type { GuessTry } from "@shoebox/core/organize/guesses";
import { OfflineError, SignedOutError, type Api, type SaveAnswer } from "./api";
import type { SaveState } from "./messages";
import { isWebPage } from "./saved-links";

/** A save that hasn't reached Shoebox yet, kept until it does (spec 2.1: saves are never lost). */
export type QueuedSave = {
  clientSaveId: string;
  url: string;
  title: string;
  note: string;
  /** The categories ticked in the popup; they go with the save. */
  categoryIds?: string[];
};

export type OutboxStore = {
  get(): Promise<QueuedSave[]>;
  set(items: QueuedSave[]): Promise<void>;
};

/** Saves being sent right now, so the background retry doesn't send them twice. */
const sending = new Set<string>();

/** Changes to the waiting saves happen one at a time, so two changes never overwrite each other. */
let outboxLock: Promise<unknown> = Promise.resolve();
function changeQueued(outbox: OutboxStore, change: (items: QueuedSave[]) => QueuedSave[]) {
  const next = outboxLock.then(async () => outbox.set(change(await outbox.get())));
  outboxLock = next.catch(() => {});
  return next;
}

const dropQueued = (outbox: OutboxStore, clientSaveId: string) =>
  changeQueued(outbox, (items) => items.filter((item) => item.clientSaveId !== clientSaveId));

/**
 * What's kept about a popup's save outside the background's memory, so the
 * save can finish after Vivaldi stops and restarts the background (bug #132).
 */
export type SaveRecord = {
  clientSaveId: string;
  url: string;
  title: string;
  note: string;
  categoryIds?: string[];
  answer: SaveAnswer | null;
  finished: boolean;
};

export type RecordStore = {
  get(clientSaveId: string): Promise<SaveRecord | null>;
  set(record: SaveRecord): Promise<void>;
};

type Options = {
  /** Whether the link is already in the library, for "Already saved" at once. */
  isSaved: (url: string) => boolean;
  signedIn: () => Promise<boolean>;
  onSaved: (normalizedUrl: string) => void;
  /** A save was taken back with ×: the toolbar mark goes away (EXT-2). */
  onCancelled?: (normalizedUrl: string) => void;
  records: RecordStore;
};

/**
 * One save from the popup (spec 2.1 and 2.2). The popup never waits for
 * Shoebox (product rule 1, bug #132): the save is kept in the extension
 * first, the popup says "Saved" at once, and the save goes to Shoebox in
 * the background. Done or closing the popup adds the note; × takes the save
 * back.
 */
export class PopupSave {
  /** Settles once Shoebox has answered (or couldn't be reached). */
  sent: Promise<void> = Promise.resolve();
  private answer: SaveAnswer | null = null;
  /** The bookmark's id, once Shoebox has answered. */
  get bookmarkId(): string | null {
    return this.answer?.id ?? null;
  }
  private page = { url: "", title: "" };
  /** Whether the page is being saved (not refused as signed out or unsaveable). */
  get started(): boolean {
    return this.page.url !== "";
  }
  private note = "";
  private categoryIds: string[] = [];
  private finished = false;

  constructor(
    private api: Api,
    private outbox: OutboxStore,
    private options: Options,
    readonly clientSaveId: string = crypto.randomUUID(),
  ) {}

  /** A save started before the background restarted; null if it's unknown. */
  static async restore(
    api: Api,
    outbox: OutboxStore,
    options: Options,
    clientSaveId: string,
  ): Promise<PopupSave | null> {
    const record = await options.records.get(clientSaveId);
    if (!record) return null;
    const save = new PopupSave(api, outbox, options, clientSaveId);
    save.page = { url: record.url, title: record.title };
    save.note = record.note;
    save.categoryIds = record.categoryIds ?? [];
    save.answer = record.answer;
    save.finished = record.finished;
    return save;
  }

  private keep() {
    return this.options.records.set({
      clientSaveId: this.clientSaveId,
      ...this.page,
      note: this.note,
      categoryIds: this.categoryIds,
      answer: this.answer,
      finished: this.finished,
    });
  }

  /**
   * `update` gets what the popup shows: at once, then again once Shoebox
   * answers. Returns the first state.
   */
  async start(
    url: string | undefined,
    title: string,
    update: (state: SaveState) => void,
  ): Promise<SaveState> {
    const first = (state: SaveState) => (update(state), state);
    if (!isWebPage(url)) return first({ state: "cannot" });
    if (!(await this.options.signedIn())) return first({ state: "signed-out" });
    this.page = { url, title };
    await this.keep();
    const already = this.options.isSaved(url);
    await changeQueued(this.outbox, (items) => [
      ...items,
      { clientSaveId: this.clientSaveId, url, title, note: "" },
    ]);
    // The popup gets this first state before anything Shoebox answers.
    const state = first(
      already
        ? { state: "already", clientSaveId: this.clientSaveId, title, url, savedAt: null, note: "" }
        : { state: "saved", clientSaveId: this.clientSaveId, title, url, savedAt: null, note: "" },
    );
    this.sent = this.send(update);
    return state;
  }

  private async send(update: (state: SaveState) => void) {
    const { url, title } = this.page;
    sending.add(this.clientSaveId);
    try {
      this.answer = await this.api.save({ url, title, clientSaveId: this.clientSaveId });
      await this.keep();
      await dropQueued(this.outbox, this.clientSaveId);
      this.options.onSaved(this.answer.normalizedUrl);
      update({
        state: this.answer.already ? "already" : "saved",
        clientSaveId: this.clientSaveId,
        title,
        url,
        savedAt: this.answer.savedAt,
        note: this.answer.note,
        categoryIds: this.answer.categoryIds ?? [],
      });
    } catch (error) {
      if (error instanceof OfflineError) {
        update({ state: "queued", clientSaveId: this.clientSaveId, title, url });
      } else if (error instanceof SignedOutError) {
        // Kept: it's sent once the extension is connected again.
        update({ state: "signed-out" });
      } else {
        await dropQueued(this.outbox, this.clientSaveId);
        update({ state: "error", message: (error as Error).message });
      }
    } finally {
      sending.delete(this.clientSaveId);
    }
  }

  setNote(text: string) {
    this.note = text;
    void this.keep().catch(() => {});
  }

  /** The categories ticked in the popup; sent with Done or when it closes. */
  setCategories(ids: string[]) {
    this.categoryIds = ids;
    void this.keep().catch(() => {});
  }

  /** Done, or the popup closed: keep the save, with the note (spec 2.1, SAVE-3). */
  async finish(): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    await this.keep();
    const note = this.note.trim();
    const categoryIds = this.categoryIds;
    if (!note && !categoryIds.length) return;
    // Kept with the waiting save first, in case the background stops meanwhile.
    await this.setQueued(this.clientSaveId, note, categoryIds);
    await this.sent;
    // Sent by the retry meanwhile (after a restart)? Then its answer is stored.
    this.answer ??= (await this.options.records.get(this.clientSaveId))?.answer ?? null;
    if (!this.answer) return; // Still waiting: the note and categories go with the save.
    try {
      if (note) await this.api.addNote(this.answer.id, note);
      if (categoryIds.length) await this.api.addCategories(this.answer.id, categoryIds);
    } catch (error) {
      if (!(error instanceof OfflineError)) throw error;
      // Offline after all: a repeat of the save brings them, which Shoebox adds.
      await changeQueued(this.outbox, (items) => [
        ...items,
        {
          clientSaveId: crypto.randomUUID(),
          ...this.page,
          note,
          ...(categoryIds.length ? { categoryIds } : {}),
        },
      ]);
    }
  }

  /** One try at the categories that fit this page. It only waits for the save, never holds it up. */
  async guesses(): Promise<GuessTry> {
    await this.sent;
    this.answer ??= (await this.options.records.get(this.clientSaveId))?.answer ?? null;
    if (!this.answer) return "unsent";
    try {
      const { categories, settled } = await this.api.guesses(this.answer.id);
      return { categories, settled };
    } catch {
      return "failed";
    }
  }

  private setQueued(clientSaveId: string, note: string, categoryIds: string[]) {
    return changeQueued(this.outbox, (items) =>
      items.map((item) =>
        item.clientSaveId === clientSaveId
          ? { ...item, note, ...(categoryIds.length ? { categoryIds } : {}) }
          : item,
      ),
    );
  }

  /**
   * × (Cancel): nothing is saved (SAVE-6). A page that was saved before
   * stays exactly as it was; a new one is taken back.
   */
  async cancel(): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    await this.keep();
    await dropQueued(this.outbox, this.clientSaveId);
    await this.sent;
    this.answer ??= (await this.options.records.get(this.clientSaveId))?.answer ?? null;
    if (this.answer && !this.answer.already) {
      await this.api.cancel(this.answer.id, this.clientSaveId);
      this.options.onCancelled?.(this.answer.normalizedUrl);
    }
  }
}

/** A right-click save: kept in the extension, then sent at once (spec 2.2). */
export async function saveLink(
  api: Api,
  outbox: OutboxStore,
  options: Options,
  url: string,
): Promise<SaveState> {
  let final: SaveState = { state: "cannot" };
  const save = new PopupSave(api, outbox, options);
  const first = await save.start(url, "", (state) => (final = state));
  if (first.state === "cannot" || first.state === "signed-out") return first;
  await save.sent;
  return final;
}

/** Sends the saves that waited for a connection. Returns how many are still waiting. */
export async function sendQueued(
  api: Api,
  outbox: OutboxStore,
  onSaved: (normalizedUrl: string) => void,
  records?: RecordStore,
): Promise<number> {
  const items = (await outbox.get()).filter((item) => !sending.has(item.clientSaveId));
  for (const item of items) {
    sending.add(item.clientSaveId);
    try {
      const answer = await api.save(item);
      onSaved(answer.normalizedUrl);
      // A popup that's still open (or × pressed after a restart) needs the answer.
      const record = await records?.get(item.clientSaveId);
      if (record && records) await records.set({ ...record, answer });
      await dropQueued(outbox, item.clientSaveId);
    } catch (error) {
      // Offline or signed out: keep it for later. A page Shoebox refuses is dropped.
      if (!(error instanceof OfflineError || error instanceof SignedOutError)) {
        await dropQueued(outbox, item.clientSaveId);
      }
    } finally {
      sending.delete(item.clientSaveId);
    }
  }
  return (await outbox.get()).length;
}
