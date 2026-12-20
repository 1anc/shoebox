import { RefreshCw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Logo } from "@shoebox/ui/logo";
import { phone, type PhoneState } from "./phone";
import { libraryAddress, startView, waitingLine } from "./start-screen";

/**
 * The app's start screen, bundled so it opens offline. Not connected yet:
 * how to connect (spec 10). Connected: opens the library, the Shoebox web
 * app. Offline: says the library needs a connection, but sharing still saves.
 */
export function Start() {
  const [state, setState] = useState<PhoneState | null>(null);
  const [online, setOnline] = useState(navigator.onLine);

  const refresh = useCallback(() => {
    void phone.getState().then(setState);
  }, []);

  useEffect(() => {
    refresh();
    const listener = phone.addListener("stateChange", setState);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      void listener.then((l) => l.remove());
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  const view = state ? startView(state, online) : null;

  useEffect(() => {
    // Replaces this screen, so Back from the library leaves the app instead of coming here.
    if (view === "library" && state) window.location.replace(libraryAddress(state));
  }, [view, state]);

  if (!state || view === "library") return null;
  const waiting = waitingLine(state.waiting, state.connected);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-space-8 px-gutter">
      <div className="type-heading flex items-center gap-space-2">
        <Logo className="size-8" decorative />
        Shoebox
      </div>

      {view === "connecting" && (
        <div role="status" className="flex flex-col gap-space-2">
          <h1 className="type-page">Connecting…</h1>
          <p className="type-body text-ink-3">Signing this phone in to your library.</p>
        </div>
      )}

      {view === "connect" && (
        <div className="flex flex-col gap-space-4">
          <div className="flex flex-col gap-space-2">
            <h1 className="type-page">Connect this phone</h1>
            <p className="type-body text-ink-3">
              Shoebox opens in your browser. Sign in there if it asks, then tap Connect. You&apos;ll
              come straight back here.
            </p>
          </div>
          {state.error && (
            <p role="alert" className="type-small text-destructive">
              {state.error}
            </p>
          )}
          <Button type="button" onClick={() => void phone.openConnectPage()}>
            <Smartphone /> Open Shoebox to connect
          </Button>
        </div>
      )}

      {view === "offline" && (
        <div className="flex flex-col gap-space-4">
          <div className="flex flex-col gap-space-2">
            <h1 className="type-page">You&apos;re offline</h1>
            <p className="type-body text-ink-3">
              The library needs a connection. Sharing to Shoebox still saves right away.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => setOnline(navigator.onLine)}>
            <RefreshCw /> Try again
          </Button>
        </div>
      )}

      {waiting && <p className="type-small text-ink-3">{waiting}</p>}
    </main>
  );
}
