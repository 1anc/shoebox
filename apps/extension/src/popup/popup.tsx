import {
  AlertCircle,
  CircleCheck,
  CloudOff,
  History,
  Info,
  Library,
  MoreHorizontal,
  Plug,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Input } from "@shoebox/ui/components/input";
import { Label } from "@shoebox/ui/components/label";
import { Textarea } from "@shoebox/ui/components/textarea";
import { Icon } from "@shoebox/ui/icon";
import { CategoryPicker, type PickerCategory } from "@shoebox/ui/shoebox/category-picker";
import { iconByName } from "@shoebox/ui/shoebox/icon-search";
import { useDeviceGuesses } from "@shoebox/ui/shoebox/use-device-guesses";
import type { CategoryList } from "../lib/api";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@shoebox/ui/components/tooltip";
import { ALL_SITES, AUTOFILL_TIP } from "../lib/autofill";
import { captureKey, describeCapture, type CaptureStatus } from "../lib/capture-progress";
import { startConnecting } from "../lib/connect";
import { openLibrary } from "../lib/open-library";
import type { GuessTry } from "@shoebox/core/organize/guesses";
import type { PopupAction, PopupRequest, SaveState } from "../lib/messages";
import { DEFAULT_ADDRESS } from "../lib/session";

/** "14 Dec 2026", as the rest of Shoebox writes dates. */
const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "";

const siteOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/**
 * The toolbar popup (spec 2.2): opening it saves the current page at once,
 * then shows the same fields as the phone's save sheet: categories and
 * "What caught your eye?".
 * Done or clicking away keeps the save; only × takes it back (spec 2.1).
 */
export function Popup() {
  const [state, setState] = useState<SaveState>({ state: "saving", title: "", url: "" });
  /** This save's id, once the background has given it one. */
  const saveId = useRef<string | null>(null);
  /** Done or × pressed before the save had an id: sent as soon as it has one. */
  const waiting = useRef<((id: string) => void) | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const capture = useCaptureStatus();
  const categoryList = useCategories();
  const { suggested, hint } = useDeviceGuesses({
    page: "url" in state && state.url ? { url: state.url, title: state.title } : null,
    copy: categoryList,
    ask: async () => {
      if (!saveId.current) return "unsent";
      const answer: GuessTry | undefined = await chrome.runtime.sendMessage({
        type: "popup-guesses",
        clientSaveId: saveId.current,
      } satisfies PopupAction);
      return answer ?? "failed";
    },
    offline: state.state === "queued",
  });
  const [picked, setPicked] = useState<string[]>([]);
  /** Ticked by the owner here, so Shoebox's later answer doesn't untick them. */
  const touched = useRef(false);

  useEffect(() => {
    let port: chrome.runtime.Port | null = null;
    let closing = false;
    const onState = (next: SaveState) => {
      if ("clientSaveId" in next && !saveId.current) {
        saveId.current = next.clientSaveId;
        waiting.current?.(next.clientSaveId);
        waiting.current = null;
      }
      // An already-saved page's categories start ticked (SAVE-4).
      if ("categoryIds" in next && next.categoryIds?.length && !touched.current) {
        setPicked(next.categoryIds);
      }
      setState(next);
    };
    const listen = (name: string) => {
      port = chrome.runtime.connect({ name });
      port.onMessage.addListener(onState);
      port.onDisconnect.addListener(() => {
        // Vivaldi stopped the background while the popup is open (bug #132):
        // connect again, so its answers still reach the popup.
        if (closing || !saveId.current) return;
        try {
          listen(`popup:${saveId.current}`);
        } catch {
          // The extension itself was reloaded; Done and × still say what happened.
        }
      });
      return port;
    };
    const tabId = Number(new URLSearchParams(location.search).get("tabId")) || undefined;
    listen("popup").postMessage({ type: "save-tab", tabId } satisfies PopupRequest);
    return () => {
      closing = true;
      port?.disconnect();
    };
  }, []);

  /** One-off messages, so they reach the background even after it restarted. */
  const tell = (message: PopupAction): Promise<unknown> =>
    Promise.race([
      chrome.runtime.sendMessage(message).catch(() => {}),
      // Never keep the owner waiting on a background that doesn't answer.
      new Promise((done) => setTimeout(done, 1000)),
    ]);
  const withId = (action: (id: string) => void) => {
    if (saveId.current) action(saveId.current);
    else waiting.current = action;
  };

  /** Done or ×: what's left to show if the browser keeps the popup open. */
  const [closedAs, setClosedAs] = useState<"saved" | "not-saved" | null>(null);
  const close = (as: "saved" | "not-saved") => {
    window.close();
    // Vivaldi sometimes ignores window.close() in a popup (bug #132): say what happened instead.
    setTimeout(() => setClosedAs(as), 150);
  };
  const noteText = useRef("");

  if (closedAs) {
    return (
      <Shell>
        <Message
          icon={closedAs === "saved" ? CircleCheck : Trash2}
          title={closedAs === "saved" ? "Saved" : "Moved to Trash"}
        >
          You can close this by clicking anywhere outside it.
        </Message>
      </Shell>
    );
  }

  if (state.state === "signed-out") return <ConnectView />;
  if (state.state === "cannot") {
    return (
      <Shell>
        <Message icon={AlertCircle} title="This page can't be saved">
          Only web pages can be saved, not browser pages like Settings.
        </Message>
      </Shell>
    );
  }
  if (state.state === "error") {
    return (
      <Shell>
        <Message icon={AlertCircle} title="Couldn't save">
          {state.message}
        </Message>
        <Button size="sm" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </Shell>
    );
  }

  const saving = state.state === "saving";
  const already = state.state === "already";
  return (
    <Shell>
      <div className="flex items-center gap-space-2">
        <Icon
          icon={state.state === "queued" ? CloudOff : CircleCheck}
          className={state.state === "queued" ? "text-ink-3" : "text-primary"}
        />
        <div role="status" className="flex-1">
          <h1 className="type-section">
            {saving
              ? "Saving…"
              : state.state === "queued"
                ? "Saved, waiting to send"
                : "Saved to library"}
          </h1>
        </div>
        {/* Open library and Move to Trash are kept out of sight in ⋯, so Done is
            the one button (design decisions 2026-12-19): both are rarely wanted
            right after saving. Move to Trash is last, after a line. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                // Keeps the save, with its note, like Done (spec 2.2).
                clearTimeout(noteTimer.current);
                withId((clientSaveId) => {
                  void tell({ type: "popup-done", clientSaveId, text: noteText.current })
                    .then(openLibrary)
                    .then(() => window.close());
                });
              }}
            >
              <Library />
              Open library
            </DropdownMenuItem>
            <AutofillSwitch />
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                clearTimeout(noteTimer.current);
                withId((clientSaveId) => {
                  void tell({ type: "popup-cancel", clientSaveId }).then(() => close("not-saved"));
                });
              }}
            >
              <Trash2 />
              Move to Trash
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {state.state === "queued" && (
        <p className="type-small text-ink-3">
          Shoebox can&apos;t be reached right now. This page goes to your library as soon as it can.
        </p>
      )}

      <div className="flex flex-col">
        <b className="type-body line-clamp-2">{state.title || state.url}</b>
        <span className="type-meta text-ink-3">{siteOf(state.url)}</span>
      </div>

      {capture && (
        <p
          aria-live="polite"
          className={
            capture.state === "failed" ? "type-small text-destructive" : "type-small text-ink-3"
          }
        >
          {describeCapture(capture)}
        </p>
      )}

      {already && (
        <div className="flex flex-col gap-space-1 rounded-md bg-surface-2 p-space-2">
          <span className="type-small flex items-center gap-space-1">
            <Icon icon={History} size="sm" />
            <span>
              <b>Already saved</b>
              {state.savedAt ? ` · first on ${day(state.savedAt)}` : ""}
            </span>
          </span>
          {state.note && <p className="type-small line-clamp-3 text-ink-3">{state.note}</p>}
        </div>
      )}

      {categoryList && (
        <section className="flex max-h-72 min-h-0 flex-col gap-space-1 overflow-y-auto">
          <h2 className="text-sm leading-none font-medium">Categories</h2>
          <CategoryPicker
            categories={categoryList.categories}
            picked={picked}
            suggested={suggested}
            steady
            hint={hint}
            onPickedChange={(ids) => {
              touched.current = true;
              setPicked(ids);
              withId(
                (clientSaveId) =>
                  void tell({ type: "popup-categories", clientSaveId, categoryIds: ids }),
              );
            }}
            onCreate={(name, parentId) =>
              // Answered by the background once Shoebox has made it.
              chrome.runtime
                .sendMessage({
                  type: "popup-create-category",
                  clientSaveId: saveId.current ?? "",
                  name,
                  parentId,
                } satisfies PopupAction)
                .then(
                  (made: { id: string } | { error: string } | undefined) =>
                    made ?? { error: "Couldn't make the category. Try again." },
                )
                .catch(() => ({ error: "Couldn't make the category. Try again." }))
            }
          />
        </section>
      )}

      <div className="flex flex-col gap-space-1">
        <Label htmlFor="note">What caught your eye?</Label>
        <Textarea
          id="note"
          rows={2}
          placeholder={
            already
              ? "Optional. Added to the note."
              : "Optional. Becomes the first line of the note."
          }
          onChange={(event) => {
            const text = event.target.value;
            noteText.current = text;
            clearTimeout(noteTimer.current);
            noteTimer.current = setTimeout(
              () => withId((clientSaveId) => void tell({ type: "popup-note", clientSaveId, text })),
              300,
            );
          }}
        />
      </div>

      <div className="flex gap-space-2">
        <Button
          className="flex-1"
          onClick={() => {
            clearTimeout(noteTimer.current);
            withId((clientSaveId) => {
              void tell({ type: "popup-done", clientSaveId, text: noteText.current }).then(() =>
                close("saved"),
              );
            });
          }}
        >
          Done
        </Button>
      </div>
    </Shell>
  );
}

/** Not connected yet: where the owner connects the extension to their Shoebox (spec 10). */
/**
 * The opt-in switch for auto-fill (spec 2.2), with its tip in an ⓘ. On is
 * the access to all sites itself: turning it on asks Vivaldi once, and
 * turning it off gives the access back.
 */
function AutofillSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void chrome.permissions.contains(ALL_SITES).then(setOn);
  }, []);
  return (
    <div className="flex items-center">
      <DropdownMenuCheckboxItem
        className="flex-1"
        checked={on ?? false}
        disabled={on === null}
        aria-describedby="autofill-tip"
        // The menu stays open, so the tick shows the answer.
        onSelect={(event) => event.preventDefault()}
        onCheckedChange={(want) => {
          setOn(want);
          void (want ? chrome.permissions.request(ALL_SITES) : chrome.permissions.remove(ALL_SITES))
            .catch(() => false)
            .then(() => chrome.permissions.contains(ALL_SITES))
            .then(setOn);
        }}
      >
        Fill in missing details
      </DropdownMenuCheckboxItem>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span aria-hidden className="px-2 text-muted-foreground">
              <Icon icon={Info} size="xs" />
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{AUTOFILL_TIP}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <span id="autofill-tip" className="sr-only">
        {AUTOFILL_TIP}
      </span>
    </div>
  );
}

function ConnectView() {
  const [address, setAddress] = useState(DEFAULT_ADDRESS);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Shell>
      <Message icon={Plug} title="Connect to Shoebox">
        Sign in to Shoebox in this browser first. Then press Connect: a Shoebox tab opens, and you
        press Connect there too.
      </Message>
      <form
        className="flex flex-col gap-space-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const issue = await startConnecting(address);
          setProblem(issue);
          if (!issue) window.close();
        }}
      >
        <div className="flex flex-col gap-space-1">
          <Label htmlFor="address">Shoebox address</Label>
          <Input
            id="address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "address-problem" : undefined}
          />
        </div>
        {problem && (
          <p id="address-problem" role="alert" className="type-small text-destructive">
            {problem}
          </p>
        )}
        <Button type="submit">Connect</Button>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="flex w-popup flex-col gap-space-3 p-space-3">{children}</main>;
}

function Message({
  icon,
  title,
  children,
}: {
  icon: typeof Plug;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-space-1">
      <h1 className="type-section flex items-center gap-space-2">
        <Icon icon={icon} className="text-ink-3" />
        {title}
      </h1>
      <p className="type-small text-ink-3">{children}</p>
    </div>
  );
}

/**
 * The categories for the picker, from the copy the extension keeps (so the
 * popup never waits), kept current when the background fetches them again.
 * Null until there is a copy (first use, or never connected).
 */
function useCategories():
  (Omit<CategoryList, "categories"> & { categories: PickerCategory[] }) | null {
  const [list, setList] = useState<CategoryList | null>(null);
  useEffect(() => {
    const onChange = (changes: Record<string, chrome.storage.StorageChange>) => {
      if ("categories" in changes) setList((changes.categories!.newValue as CategoryList) ?? null);
    };
    void chrome.storage.local
      .get("categories")
      .then(({ categories }) => setList((categories as CategoryList | undefined) ?? null));
    chrome.storage.local.onChanged.addListener(onChange);
    return () => chrome.storage.local.onChanged.removeListener(onChange);
  }, []);
  if (!list) return null;
  return {
    ...list,
    categories: list.categories.map((c) => ({ ...c, icon: iconByName(c.icon) })),
  };
}

/**
 * How far the Reddit capture in this popup's tab has got (spec 3), kept
 * current as the tab sends progress.
 */
function useCaptureStatus(): CaptureStatus | null {
  const [status, setStatus] = useState<CaptureStatus | null>(null);
  useEffect(() => {
    let key: string | null = null;
    const fromSearch = Number(new URLSearchParams(location.search).get("tabId")) || undefined;
    const onChange = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (key && key in changes) setStatus((changes[key]!.newValue as CaptureStatus) ?? null);
    };
    void (async () => {
      const tabId =
        fromSearch ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
      if (tabId === undefined) return;
      key = captureKey(tabId);
      const stored = (await chrome.storage.session.get(key))[key] as CaptureStatus | undefined;
      setStatus(stored ?? null);
    })();
    chrome.storage.session.onChanged.addListener(onChange);
    return () => chrome.storage.session.onChanged.removeListener(onChange);
  }, []);
  return status;
}
