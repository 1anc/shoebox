"use client";

import { useSyncExternalStore } from "react";
import { NOTHING, Outbox, type Kept, type Reply, type Store, type Wire } from "./outbox";
import { whileSaving } from "./saving";

/** The outbox of this page: the server on one side, the browser's storage on the other. */

async function ask(address: string, body: object, signal: AbortSignal): Promise<Reply> {
  const response = await fetch(address, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  // Signed out: the proxy sends every request to the sign-in screen.
  if (response.redirected || response.status === 401) return { state: "signed_out" };
  // What the server will never take is for the owner to decide about, not to repeat.
  if (response.status === 400 || response.status === 403 || response.status === 413)
    return { state: "called_off" };
  if (!response.ok) return null;
  return (await response.json()) as Reply;
}

const wire: Wire = {
  post: ({ id, name, args }, age, signal) =>
    ask("/api/changes", { name, args, tag: { id, age } }, signal),
  settle: (id, signal) => ask("/api/changes/settle", { id }, signal),
};

/**
 * IndexedDB, because it can be told to write to disk at once: an Android app
 * that is swiped away gets no time to finish. Each page keeps its own list and
 * holds a lock for as long as it lives; a list without a lock is from a page
 * that is gone.
 */
const PAGES = "pages";
type Page = { owner: string; changes: Kept[] };
const lockOf = (page: string) => `shoebox-changes-${page}`;

function openStore(): Store {
  const page = crypto.randomUUID();
  // Never let go: the browser does that when the page is gone.
  const locked = new Promise<void>((have) => {
    void navigator.locks?.request(lockOf(page), () => {
      have();
      return new Promise(() => {});
    });
  });
  const db = new Promise<IDBDatabase>((open, fail) => {
    const request = indexedDB.open("shoebox-changes", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PAGES);
    request.onsuccess = () => open(request.result);
    request.onerror = () => fail(request.error ?? new Error("No storage"));
  });
  // Without storage (a private window) changes are still sent and retried.
  db.catch(() => undefined);
  const write = async (work: (pages: IDBObjectStore) => void) => {
    const tx = (await db).transaction(PAGES, "readwrite", { durability: "strict" });
    work(tx.objectStore(PAGES));
    await new Promise<void>((done, fail) => {
      tx.oncomplete = () => done();
      tx.onabort = () => fail(tx.error ?? new Error("Not kept"));
    });
  };

  let kept = false;
  return {
    keep(owner, changes) {
      if (!changes.length && !kept) return;
      kept = changes.length > 0;
      void write((pages) => {
        if (changes.length) pages.put({ owner, changes } satisfies Page, page);
        else pages.delete(page);
      }).catch(() => undefined);
    },
    async adopt(owner, freshAfter, take) {
      // Without locks there is no telling which pages are gone: leave them be.
      if (!navigator.locks) return false;
      let later = false;
      try {
        await locked;
        const { held = [] } = await navigator.locks.query();
        const alive = new Set(held.map((l) => l.name));
        await write((pages) => {
          const left: Kept[] = [];
          const cursor = pages.openCursor();
          cursor.onsuccess = () => {
            const at = cursor.result;
            if (!at) {
              if (left.length) {
                pages.put({ owner, changes: take(left) } satisfies Page, page);
                kept = true;
              }
              return;
            }
            const { owner: whose, changes } = at.value as Page;
            if (whose === owner && at.key !== page && !alive.has(lockOf(String(at.key)))) {
              if (changes.some((c) => c.madeAt > freshAfter)) later = true;
              else {
                left.push(...changes);
                at.delete();
              }
            }
            at.continue();
          };
        });
      } catch {
        return false;
      }
      return later;
    },
  };
}

const nothing: Store = { keep: () => {}, adopt: async () => false };

export const outbox = new Outbox(wire, typeof indexedDB === "undefined" ? nothing : openStore());

if (typeof window !== "undefined") {
  window.addEventListener("online", () => outbox.tryNow());
  document.addEventListener("visibilitychange", () => outbox.tryNow());
  // While anything is on its way, closing the page asks first.
  let settled: (() => void) | null = null;
  outbox.subscribe(() => {
    const sending = outbox.read().sending > 0;
    if (sending && !settled) void whileSaving(() => new Promise<void>((r) => (settled = r)));
    else if (!sending) {
      settled?.();
      settled = null;
    }
  });
}

/** Sends a change (see Outbox.send). */
export const send: Outbox["send"] = (label, name, ...args) => outbox.send(label, name, ...args);

/** What the outbox is doing, for the screen. */
export const useOutbox = () => useSyncExternalStore(outbox.subscribe, outbox.read, () => NOTHING);
