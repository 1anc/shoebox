/**
 * The extension's own sign-in (spec 10, decisions.md 2026-12-15). It comes
 * from Shoebox's connect page and is kept in the extension's storage.
 */
export type Session = {
  /** Shoebox's address, such as https://bookmarking-app-one.vercel.app */
  address: string;
  accessToken: string;
  refreshToken: string;
  /** When the access token runs out, in seconds since 1970. */
  expiresAt: number;
  email: string;
};

export type SessionStore = {
  get(): Promise<Session | null>;
  set(session: Session | null): Promise<void>;
};

/** The owner's own copy of Shoebox. A self-hosted copy types its own address. */
export const DEFAULT_ADDRESS = "https://bookmarking-app-one.vercel.app";

/** The origin part of a typed address ("https://x.vercel.app"); null if it isn't one. */
export function cleanAddress(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    if (!local && !url.hostname.includes(".")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Reads a session handed over by the connect page; null when it's malformed. */
export function sessionFromConnect(value: unknown, address: string): Session | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.accessToken !== "string" ||
    typeof v.refreshToken !== "string" ||
    typeof v.expiresAt !== "number" ||
    typeof v.email !== "string"
  ) {
    return null;
  }
  return {
    address,
    accessToken: v.accessToken,
    refreshToken: v.refreshToken,
    expiresAt: v.expiresAt,
    email: v.email,
  };
}

/** The session kept in chrome.storage.local. */
export const chromeSessionStore: SessionStore = {
  async get() {
    const { session } = await chrome.storage.local.get("session");
    return (session as Session | undefined) ?? null;
  },
  async set(session) {
    if (session) await chrome.storage.local.set({ session });
    else await chrome.storage.local.remove("session");
  },
};
