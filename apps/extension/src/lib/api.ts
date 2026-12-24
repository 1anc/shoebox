import type { RedditCapture } from "@shoebox/core/enrich/reddit-page";
import type { GuessAnswer } from "@shoebox/core/organize/guesses";
import type { Session, SessionStore } from "./session";

/** What saving a page answers (apps/web/app/api/extension/save). */
export type SaveAnswer = {
  id: string;
  already: boolean;
  normalizedUrl: string;
  /** When it was first saved (ISO time). */
  savedAt: string | null;
  /** The note it already has, when it was saved before. */
  note: string;
  /** The categories it's already in, when it was saved before (SAVE-4). */
  categoryIds?: string[];
};

/** The categories the popup offers (apps/web/app/api/extension/categories). */
export type CategoryList = {
  categories: { id: string; name: string; parent_id: string | null; icon: string }[];
  /** The biggest ones, for a library small enough to show whole. */
  suggested: string[];
  /** What the popup guesses from by itself (`readHabits`). Missing in an older copy. */
  habits?: unknown;
};

/** The extension isn't signed in, or its sign-in ran out: The owner connects again. */
export class SignedOutError extends Error {
  constructor() {
    super("signed-out");
  }
}
/** Shoebox couldn't be reached (offline, or the site is down). Worth trying again. */
export class OfflineError extends Error {}
/** Shoebox answered with a problem it explains in plain English. */
export class ShoeboxError extends Error {}

/** Refresh the sign-in this long before it runs out. */
const REFRESH_EARLY_S = 60;

/**
 * Talks to Shoebox's /api/extension calls with the extension's own sign-in,
 * refreshing it when it's about to run out.
 */
export function createApi(store: SessionStore, fetchFn: typeof fetch = fetch, now = Date.now) {
  // Supabase lets each refresh token be used once, so two refreshes must never overlap.
  let refreshing: Promise<Session> | null = null;

  async function send(address: string, path: string, init: RequestInit): Promise<Response> {
    try {
      // credentials: a Vercel preview needs the browser's Vercel sign-in cookie.
      return await fetchFn(`${address}${path}`, { ...init, credentials: "include" });
    } catch {
      throw new OfflineError("Couldn't reach Shoebox. Check your connection.");
    }
  }

  async function refresh(session: Session): Promise<Session> {
    refreshing ??= (async () => {
      const response = await send(session.address, "/api/extension/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (response.status === 401) {
        await store.set(null);
        throw new SignedOutError();
      }
      if (!response.ok) throw new OfflineError("Couldn't reach Shoebox's sign-in. Try again.");
      const fresh = (await response.json()) as Pick<
        Session,
        "accessToken" | "refreshToken" | "expiresAt"
      >;
      const next = { ...session, ...fresh };
      await store.set(next);
      return next;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let session = await store.get();
    if (!session) throw new SignedOutError();
    if (session.expiresAt - REFRESH_EARLY_S <= now() / 1000) session = await refresh(session);
    const request = (s: Session) =>
      send(s.address, path, {
        ...init,
        headers: {
          ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}),
          ...(init.headers as Record<string, string> | undefined),
          authorization: `Bearer ${s.accessToken}`,
        },
      });
    let response = await request(session);
    if (response.status === 401) {
      // The token may have been revoked early; one fresh try.
      session = await refresh(session);
      response = await request(session);
      if (response.status === 401) {
        await store.set(null);
        throw new SignedOutError();
      }
    }
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      if (response.status >= 500 && response.status !== 503) {
        throw new OfflineError(body.error ?? "Shoebox had a problem. Try again.");
      }
      throw new ShoeboxError(body.error ?? "Shoebox had a problem. Try again.");
    }
    return body as T;
  }

  const post = <T>(path: string, body: unknown) =>
    call<T>(path, { method: "POST", body: JSON.stringify(body) });

  return {
    /** A note given here is added to the bookmark, below any earlier note. */
    save: (page: {
      url: string;
      title: string;
      clientSaveId: string;
      note?: string;
      categoryIds?: string[];
    }) => post<SaveAnswer>("/api/extension/save", page),
    categories: () => call<CategoryList>("/api/extension/categories"),
    /** The categories that fit a saved bookmark (spec 2.2). Asked after the save, never with it. */
    guesses: (id: string) =>
      call<GuessAnswer>(`/api/extension/category-guesses/${encodeURIComponent(id)}`),
    createCategory: (name: string, parentId: string | null) =>
      post<{ id: string }>("/api/extension/categories", { name, parentId }),
    /** Adds categories to a saved bookmark; never takes any away. */
    addCategories: (id: string, categoryIds: string[]) =>
      post<{ ok: true }>("/api/extension/bookmark-categories", { id, categoryIds }),
    addNote: (id: string, note: string) =>
      post<{ noteAdded: boolean }>("/api/extension/note", { id, note }),
    cancel: (id: string, clientSaveId: string) =>
      post<{ ok: true }>("/api/extension/cancel", { id, clientSaveId }),
    links: () => call<{ links: string[]; needsDetails?: string[] }>("/api/extension/links"),
    /** Auto-fill: a "needs details" page as the open tab shows it (spec 2.2). */
    details: (page: { url: string; startUrl?: string; html: string; contentType: string }) =>
      post<{ ok: true; id: string }>("/api/extension/details", page),
    /** A Reddit post and its comments, read from the open tab (spec 3). */
    reddit: (id: string, capture: RedditCapture) =>
      post<{ ok: true; commentsSaved: number; linksAdded: number }>("/api/extension/reddit", {
        id,
        capture,
      }),
    /** One of a Reddit post's pictures, downloaded by the extension (spec 3). */
    redditImage: (
      id: string,
      url: string,
      picture: Blob,
      size: { w?: number; h?: number } = {},
    ) => {
      const query = new URLSearchParams({ id, url });
      if (size.w) query.set("w", String(size.w));
      if (size.h) query.set("h", String(size.h));
      return call<{ ok: true; position: number; already: boolean }>(
        `/api/extension/reddit-image?${query}`,
        {
          method: "POST",
          body: picture,
          headers: { "content-type": picture.type || "application/octet-stream" },
        },
      );
    },
    /** The tab showed no post the reader understands: told, so it isn't lost without a word. */
    redditProblem: (id: string, problem: string) =>
      post<{ ok: true }>("/api/extension/reddit", { id, problem }),
  };
}

export type Api = ReturnType<typeof createApi>;
