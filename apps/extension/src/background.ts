/**
 * The extension's background (spec 2.2): saves pages and links, keeps the
 * toolbar mark for already-saved pages, and takes the sign-in from
 * Shoebox's connect page.
 */
import { createApi, OfflineError, SignedOutError, type CategoryList } from "./lib/api";
import { badgeColour } from "./lib/badge-colour";
import type {
  ConnectRequest,
  PopupAction,
  PopupRequest,
  RedditCaptured,
  RedditProgress,
  SaveState,
} from "./lib/messages";
import {
  captureKey,
  drawRing,
  isCapturing,
  ringFraction,
  captureTitle,
  type CaptureStatus,
} from "./lib/capture-progress";
import {
  PopupSave,
  saveLink,
  sendQueued,
  type OutboxStore,
  type QueuedSave,
  type RecordStore,
  type SaveRecord,
} from "./lib/saver";
import { SavedLinks } from "./lib/saved-links";
import { ALL_SITES, MAX_PAGE_CHARS, NeedsDetails, readOpenPage } from "./lib/autofill";
import { chromeSessionStore, sessionFromConnect } from "./lib/session";

const api = createApi(chromeSessionStore);
let saved = new SavedLinks();
let needsDetails = new NeedsDetails();
/** Set once the saved links are loaded from storage after the background wakes. */
const ready = loadSavedLinks();

const outbox: OutboxStore = {
  async get() {
    const { outbox: items } = await chrome.storage.local.get("outbox");
    return (items as QueuedSave[] | undefined) ?? [];
  },
  async set(items) {
    await chrome.storage.local.set({ outbox: items });
    if (items.length) await chrome.alarms.create("outbox", { periodInMinutes: 1 });
    else await chrome.alarms.clear("outbox");
  },
};

async function loadSavedLinks() {
  const { savedLinks } = await chrome.storage.local.get("savedLinks");
  saved = new SavedLinks((savedLinks as string[] | undefined) ?? []);
  const { needsDetails: needing } = await chrome.storage.local.get("needsDetails");
  needsDetails = new NeedsDetails((needing as string[] | undefined) ?? []);
}

function remember(normalizedUrl: string) {
  saved.add(normalizedUrl);
  void chrome.storage.local.set({ savedLinks: saved.toArray() });
  void markAllTabs();
}

/** A save taken back with ×: its page loses the ✓ mark. */
function forget(normalizedUrl: string) {
  saved.remove(normalizedUrl);
  void chrome.storage.local.set({ savedLinks: saved.toArray() });
  void markAllTabs();
}

/**
 * Fetches the categories again for the popup's picker (spec 2.2), which shows
 * the copy kept here at once. Offline: the copy stays as it was.
 */
async function refreshCategories() {
  try {
    await chrome.storage.local.set({ categories: await api.categories() });
  } catch (error) {
    if (error instanceof SignedOutError) await chrome.storage.local.remove("categories");
  }
}

/** Fetches the list of saved links again (after sign-in, then every 30 minutes). */
async function refreshSavedLinks() {
  void refreshCategories();
  try {
    const { links, needsDetails: needing = [] } = await api.links();
    saved = new SavedLinks(links);
    needsDetails = new NeedsDetails(needing);
    await chrome.storage.local.set({ savedLinks: links, needsDetails: needing });
  } catch (error) {
    if (error instanceof SignedOutError) {
      saved = new SavedLinks();
      needsDetails = new NeedsDetails();
      await chrome.storage.local.remove(["savedLinks", "needsDetails"]);
    }
    // Offline: keep the list we have and try again at the next refresh.
  }
  await markAllTabs();
}

// The toolbar mark (EXT-2) ------------------------------------------------------

/**
 * The address a tab's page is saved under: where the tab started when that is
 * the saved one and the page it landed on isn't (a Reddit share link that
 * redirected to its post, #123), so it isn't saved a second time.
 */
async function savedAddress(tabId: number, url: string | undefined): Promise<string | undefined> {
  const key = `start:${tabId}`;
  const start = (await chrome.storage.session.get(key))[key] as string | undefined;
  return start && !saved.has(url) && saved.has(start) ? start : url;
}

async function markTab(tabId: number, url: string | undefined) {
  await ready;
  const isSaved = saved.has(await savedAddress(tabId, url));
  // While a Reddit capture's ring is filling, the ✓ waits until it's done (the owner's choice).
  const key = captureKey(tabId);
  const capture = (await chrome.storage.session.get(key))[key] as CaptureStatus | undefined;
  const capturing = isCapturing(capture);
  await chrome.action.setBadgeText({ tabId, text: isSaved && !capturing ? "✓" : "" });
  // After a Reddit capture, the hover text says how many comments it kept.
  await chrome.action.setTitle({
    tabId,
    title:
      capture && (capturing || capture.state !== "saving")
        ? captureTitle(capture)
        : isSaved
          ? "Shoebox: already saved"
          : "Save to Shoebox",
  });
}

async function markAllTabs() {
  for (const tab of await chrome.tabs.query({})) {
    if (tab.id !== undefined) await markTab(tab.id, tab.url).catch(() => {});
  }
}

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  // A new page in the tab: an earlier Reddit capture's progress no longer applies.
  if (change.url) void chrome.storage.session.remove(captureKey(tabId));
  if (change.url || change.status === "complete") void markTab(tabId, tab.url);
  if (change.status === "complete") void autofill(tabId, tab.url);
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab) await markTab(tabId, tab.url);
});

// Auto-fill for "needs details" bookmarks (spec 2.2, DET-1) ---------------------

/**
 * A page Shoebox couldn't read was opened: with the owner's switch on (access
 * to all sites), the page as the tab shows it is sent, and Shoebox reads its
 * details from that. Any other page is never read or sent.
 */
async function autofill(tabId: number, url: string | undefined) {
  await ready;
  const startKey = `start:${tabId}`;
  const startUrl = (await chrome.storage.session.get(startKey))[startKey] as string | undefined;
  const key = needsDetails.wanted(startUrl, url);
  if (!key || !(await chrome.permissions.contains(ALL_SITES))) return;
  needsDetails.tryOnce(key);
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: readOpenPage,
      args: [MAX_PAGE_CHARS],
    });
    const page = result?.result as ReturnType<typeof readOpenPage> | undefined;
    if (!page?.html) return;
    await api.details(startUrl && startUrl !== page.url ? { ...page, startUrl } : page);
    needsDetails.done(key);
    await chrome.storage.local.set({ needsDetails: needsDetails.toArray() });
  } catch (error) {
    // Offline, signed out or a page that can't be read: it's tried again
    // after the list is next fetched. The bookmark stays as it was.
    console.warn("Couldn't fill in the details", error);
  }
}

/**
 * Where each tab's page started, before any redirect (Issue #123): a Reddit
 * share link lands on the post's own address, but its bookmark is saved
 * under the share link.
 */
chrome.webNavigation.onBeforeNavigate.addListener(({ tabId, frameId, url }) => {
  if (frameId === 0) void chrome.storage.session.set({ [`start:${tabId}`]: url });
});
chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(`start:${tabId}`));

/** The switch was just turned on: fill in the pages that are already open. */
chrome.permissions.onAdded.addListener(async () => {
  if (!(await chrome.permissions.contains(ALL_SITES))) return;
  for (const tab of await chrome.tabs.query({ status: "complete" })) {
    if (tab.id !== undefined) void autofill(tab.id, tab.url);
  }
});

// Saving from the popup (EXT-1) -------------------------------------------------

/**
 * What the background knows about each popup save, kept in the browser's
 * session storage so a save can finish after Vivaldi stops and restarts the
 * background while the popup is open (bug #132).
 */
const records: RecordStore = {
  async get(clientSaveId) {
    const key = `save:${clientSaveId}`;
    return ((await chrome.storage.session.get(key))[key] as SaveRecord | undefined) ?? null;
  },
  async set(record) {
    await chrome.storage.session.set({ [`save:${record.clientSaveId}`]: record });
  },
};

function saveOptions() {
  return {
    isSaved: (url: string) => saved.has(url),
    signedIn: async () => (await chromeSessionStore.get()) !== null,
    onSaved: remember,
    onCancelled: forget,
    records,
  };
}

/** Saves of popups open now, and the port each popup listens on. */
const live = new Map<string, PopupSave>();
const popupPorts = new Map<string, chrome.runtime.Port>();

async function popupSave(clientSaveId: string): Promise<PopupSave | null> {
  const known = live.get(clientSaveId);
  if (known) return known;
  const restored = await PopupSave.restore(api, outbox, saveOptions(), clientSaveId);
  // Kept, so Done and the popup closing share one save after a restart.
  if (restored && !live.has(clientSaveId)) live.set(clientSaveId, restored);
  return live.get(clientSaveId) ?? null;
}

function tellPopup(clientSaveId: string, state: SaveState) {
  try {
    popupPorts.get(clientSaveId)?.postMessage(state);
  } catch {
    // The popup closed already.
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "popup") {
    const save = new PopupSave(api, outbox, saveOptions());
    const id = save.clientSaveId;
    popupPorts.set(id, port);
    live.set(id, save);
    port.onMessage.addListener(async (message: PopupRequest) => {
      if (message.type !== "save-tab") return;
      await ready;
      // A good moment to send saves that waited for a connection,
      // and to bring the popup's categories up to date.
      void sendQueued(api, outbox, remember, records).catch(() => {});
      void refreshCategories();
      const [tab] = message.tabId
        ? [await chrome.tabs.get(message.tabId)]
        : await chrome.tabs.query({ active: true, currentWindow: true });
      const address = tab?.id !== undefined ? await savedAddress(tab.id, tab.url) : tab?.url;
      await save.start(address ?? "", tab?.title ?? "", (state) => {
        if (state.state === "cannot" || state.state === "signed-out" || state.state === "error") {
          try {
            port.postMessage(state);
          } catch {
            // The popup closed already.
          }
        } else tellPopup(id, state);
      });
      // A Reddit post: read its comments from the tab too (spec 3). Started
      // now, not after Shoebox answers: Vivaldi can stop the background
      // before then, and the tab carries on by itself.
      if (tab?.id !== undefined && tab.url && isRedditPost(tab.url) && save.started) {
        void chrome.storage.session.remove(captureKey(tab.id));
        void captureReddit(tab.id, { clientSaveId: id, url: tab.url, title: tab.title ?? "" });
      }
    });
    port.onDisconnect.addListener(() => closedPopup(id, port));
  } else if (port.name.startsWith("popup:")) {
    // The popup reconnected after the background restarted.
    const id = port.name.slice("popup:".length);
    popupPorts.set(id, port);
    port.onDisconnect.addListener(() => closedPopup(id, port));
  }
});

/** Closing the popup without Done or × keeps the save, with its note (SAVE-3). */
function closedPopup(clientSaveId: string, port: chrome.runtime.Port) {
  if (popupPorts.get(clientSaveId) !== port) return;
  popupPorts.delete(clientSaveId);
  void popupSave(clientSaveId)
    .then((save) => save?.finish())
    .catch(() => {})
    // Kept a little longer, for a Done or × still on its way.
    .finally(() => setTimeout(() => live.delete(clientSaveId), 10_000));
}

chrome.runtime.onMessage.addListener((message: PopupAction, _sender, respond) => {
  if (!message?.type?.startsWith("popup-")) return;
  if (message.type === "popup-create-category") {
    void createCategory(message.name, message.parentId).then(respond);
    return true;
  }
  void (async () => {
    const save = await popupSave(message.clientSaveId);
    if (!save) return respond(message.type === "popup-guesses" ? "failed" : { ok: false });
    if (message.type === "popup-guesses") return respond(await save.guesses());
    if (message.type === "popup-note") save.setNote(message.text);
    if (message.type === "popup-categories") save.setCategories(message.categoryIds);
    if (message.type === "popup-done") {
      save.setNote(message.text);
      void save.finish().catch(() => {});
    }
    if (message.type === "popup-cancel") {
      void save.cancel().catch((error: unknown) => console.error("Couldn't take back", error));
    }
    // Answered once Done or × has taken hold (finish and cancel mark the save
    // at once), so the popup can close without its closing undoing them.
    respond({ ok: true });
  })();
  return true;
});

/** "+ Create" in the popup's picker (SAVE-9); the new one joins the kept copy at once. */
async function createCategory(
  name: string,
  parentId: string | null,
): Promise<{ id: string } | { error: string }> {
  try {
    const { id } = await api.createCategory(name, parentId);
    const { categories } = await chrome.storage.local.get("categories");
    const list = (categories as CategoryList | undefined) ?? { categories: [], suggested: [] };
    await chrome.storage.local.set({
      categories: {
        ...list,
        categories: [...list.categories, { id, name: name.trim(), parent_id: parentId, icon: "" }],
      },
    });
    return { id };
  } catch (error) {
    return {
      error:
        error instanceof OfflineError
          ? "Shoebox can't be reached, so a new category can't be made right now."
          : (error as Error).message,
    };
  }
}

/** Bigger pictures are skipped: Shoebox takes at most 4 MB a request. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/**
 * Downloads a saved Reddit post's pictures here, in the owner's browser
 * (Reddit often refuses servers), and sends them to Shoebox one at a time,
 * so a deleted post still shows them (spec 3). A picture that fails is
 * skipped; capturing the post again tries it again.
 */
async function keepRedditImages(bookmarkId: string, images: string[]) {
  let kept = 0;
  for (const url of images) {
    try {
      const response = await fetch(url, { credentials: "omit" });
      if (!response.ok) continue;
      const picture = await response.blob();
      if (!picture.size || picture.size > MAX_IMAGE_BYTES) continue;
      const bitmap = await createImageBitmap(picture).catch(() => null);
      const size = bitmap ? { w: bitmap.width, h: bitmap.height } : {};
      bitmap?.close();
      await api.redditImage(bookmarkId, url, picture, size);
      kept += 1;
    } catch (error) {
      console.warn("Couldn't keep a Reddit picture", error);
    }
  }
  return kept;
}

// Reddit posts: comments from the open tab (spec 3, capture route 1) ----------

/** Reddit's post pages, the ones its page reader understands. */
export const isRedditPost = (url: string | undefined) =>
  !!url && /^https:\/\/(www\.)?reddit\.com\/(r|u|user)\/[^/]+\/comments\/[a-z0-9]+/i.test(url);

/** The comment cap (spec 3: starts at 1,000; a Settings choice later). */
const REDDIT_CAPTURE = { cap: 1000, timeLimitMs: 60_000, roundMs: 2500 };

async function captureReddit(
  tabId: number,
  save: { clientSaveId: string; url: string; title: string },
) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["reddit-capture.js"] });
    // Started, not waited for: the tab sends the result back when it's done.
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (options) => {
        const run = (globalThis as { shoeboxCaptureReddit?: (o: typeof options) => Promise<void> })
          .shoeboxCaptureReddit;
        void run?.(options);
      },
      args: [{ ...REDDIT_CAPTURE, ...save }],
    });
  } catch (error) {
    // The tab closed or moved on; the phone's capture can fill in later.
    console.warn("Couldn't read the Reddit tab", error);
  }
}

/**
 * The bookmark a capture belongs to. The background may have restarted since
 * the save, so it looks in the kept record, and failing that sends the save
 * again: the same save id never makes a second bookmark.
 */
async function bookmarkFor(message: RedditCaptured): Promise<string> {
  const save = live.get(message.clientSaveId);
  if (save) await save.sent;
  const known = save?.bookmarkId ?? (await records.get(message.clientSaveId))?.answer?.id;
  if (known) return known;
  const answer = await api.save({
    url: message.url,
    title: message.title,
    clientSaveId: message.clientSaveId,
  });
  return answer.id;
}

// Progress for the toolbar ring and the popup ------------------------------------

async function setCaptureStatus(tabId: number, status: CaptureStatus) {
  await chrome.storage.session.set({ [captureKey(tabId)]: status });
}

let iconPicture: Promise<ImageBitmap> | null = null;
function icon(): Promise<ImageBitmap> {
  iconPicture ??= fetch(chrome.runtime.getURL("icons/icon-32.png"))
    .then((response) => response.blob())
    .then((blob) => createImageBitmap(blob));
  return iconPicture;
}

/** Draws the ring on this tab's toolbar icon; null puts the plain icon back. */
async function showRing(tabId: number, fraction: number | null) {
  if (fraction === null) {
    await chrome.action.setIcon({
      tabId,
      path: { 16: "icons/icon-16.png", 32: "icons/icon-32.png" },
    });
    return;
  }
  const picture = await icon();
  await chrome.action.setIcon({
    tabId,
    imageData: {
      16: drawRing(picture, 16, fraction, badgeColour()),
      32: drawRing(picture, 32, fraction, badgeColour()),
    },
  });
}

chrome.runtime.onMessage.addListener((message: RedditProgress, sender) => {
  const tabId = sender.tab?.id;
  if (message?.type !== "reddit-progress" || tabId === undefined) return;
  const { loaded, total, cap, timeUsed } = message;
  void (async () => {
    // A late progress note never undoes a capture that has already finished.
    const key = captureKey(tabId);
    const current = (await chrome.storage.session.get(key))[key] as CaptureStatus | undefined;
    if (current && current.state !== "saving") return;
    const status: CaptureStatus = { state: "saving", loaded, total, cap, at: Date.now(), timeUsed };
    await setCaptureStatus(tabId, status);
    await chrome.action.setBadgeText({ tabId, text: "" });
    await chrome.action.setTitle({ tabId, title: captureTitle(status) });
    await showRing(tabId, ringFraction(loaded, total, cap, timeUsed));
  })().catch(() => {});
});

chrome.runtime.onMessage.addListener((message: RedditCaptured, sender) => {
  if (message?.type !== "reddit-captured") return;
  const tabId = sender.tab?.id;
  const finish = async (status: CaptureStatus) => {
    if (tabId === undefined) return;
    await setCaptureStatus(tabId, status);
    await showRing(tabId, null).catch(() => {});
    // The ring is gone: the ✓ comes back.
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab) await markTab(tabId, tab.url);
  };
  void (async () => {
    await ready;
    const id = await bookmarkFor(message);
    if (message.capture) {
      const answer = await api.reddit(id, message.capture);
      // The post's pictures, once its comments are kept (spec 3).
      void keepRedditImages(id, message.capture.post.images);
      await finish({
        state: "done",
        kept: answer.commentsSaved,
        total: message.capture.post.commentCount ?? null,
      });
    } else {
      await api.redditProblem(id, "no-post");
      await finish({ state: "failed", reason: "unreadable" });
    }
  })().catch(async (error: unknown) => {
    console.warn("Couldn't send the Reddit comments", error);
    await finish({ state: "failed", reason: "not-sent" }).catch(() => {});
  });
});

// Right-click: save a link (spec 2.2) -------------------------------------------

chrome.runtime.onInstalled.addListener(() => {
  // Clear first, so items from an older version (such as "Open library" on the
  // toolbar button, now the browser's own "Shoebox" item via homepage_url in
  // the manifest) don't stay behind after an update.
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save-link",
      title: "Save link to Shoebox",
      contexts: ["link"],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== "save-link" || !info.linkUrl) return;
  const state = await saveLink(api, outbox, saveOptions(), info.linkUrl);
  const messages: Partial<Record<SaveState["state"], string>> = {
    saved: "Saved to your library.",
    already: "Already in your library.",
    queued: "Saved. It goes to Shoebox when the connection is back.",
    cannot: "This link can't be saved.",
    "signed-out": "Connect the extension first: click the Shoebox button in the toolbar.",
  };
  const message =
    messages[state.state] ?? (state.state === "error" ? state.message : "Couldn't save.");
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title: "Shoebox",
    message,
  });
});

// Signing in through Shoebox's connect page (spec 10) ---------------------------

chrome.runtime.onMessage.addListener((message: ConnectRequest, sender, respond) => {
  if (message?.type !== "connect-session") return;
  void (async () => {
    const { connectAddress } = await chrome.storage.local.get("connectAddress");
    // Only the connect page of the address the owner chose can sign the extension in.
    const from = sender.url ? new URL(sender.url) : null;
    if (
      !from ||
      from.origin !== connectAddress ||
      !from.pathname.startsWith("/extension/connect")
    ) {
      return respond({ ok: false });
    }
    const session = sessionFromConnect(message.session, from.origin);
    if (!session) return respond({ ok: false });
    await chromeSessionStore.set(session);
    respond({ ok: true });
    await refreshSavedLinks();
    await sendQueued(api, outbox, remember, records).catch(() => {});
  })();
  return true;
});

// Background clocks ------------------------------------------------------------

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "links") void refreshSavedLinks();
  if (alarm.name === "outbox") void sendQueued(api, outbox, remember, records);
});

async function start() {
  await chrome.action.setBadgeBackgroundColor({ color: badgeColour() });
  await chrome.action.setBadgeTextColor?.({ color: "#ffffff" });
  await chrome.alarms.create("links", { periodInMinutes: 30 });
  await refreshSavedLinks();
}

chrome.runtime.onStartup.addListener(() => void start());
chrome.runtime.onInstalled.addListener(() => void start());
