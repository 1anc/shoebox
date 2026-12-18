"use client";

import { Check, Plug } from "lucide-react";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Icon } from "@shoebox/ui/icon";
import { connectExtension } from "./actions";
import { CONNECT_MESSAGE, isConnectedReply } from "./messages";

/** How long to wait for the extension to say it got the sign-in. */
const WAIT_MS = 3000;

type State = { step: "idle" | "connecting" | "done"; error?: string };

/** Hands a new sign-in to the extension through this page (spec 10). */
export function ConnectButton() {
  const [state, setState] = useState<State>({ step: "idle" });

  async function connect() {
    setState({ step: "connecting" });
    const session = await connectExtension();
    if ("error" in session) return setState({ step: "idle", error: session.error });
    const answered = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        window.removeEventListener("message", onReply);
        resolve(false);
      }, WAIT_MS);
      function onReply(event: MessageEvent) {
        if (event.source !== window || !isConnectedReply(event.data)) return;
        clearTimeout(timer);
        window.removeEventListener("message", onReply);
        resolve(true);
      }
      window.addEventListener("message", onReply);
    });
    // Only the extension's helper on this page listens; the message never leaves the page.
    window.postMessage({ type: CONNECT_MESSAGE, session }, window.location.origin);
    if (await answered) return setState({ step: "done" });
    setState({
      step: "idle",
      error:
        "The extension didn't answer. Check it's installed and switched on in Vivaldi, reload this page, and try again.",
    });
  }

  if (state.step === "done") {
    return (
      <div className="flex flex-col gap-space-2" role="status">
        <Icon icon={Check} className="text-primary" />
        <h1 className="type-page">Extension connected</h1>
        <p className="type-body text-ink-3">
          You can close this tab. Click the Shoebox button in Vivaldi&apos;s toolbar to save a page.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-space-4">
      <div>
        <h1 className="type-page">Connect the Vivaldi extension</h1>
        <p className="type-body text-ink-3">
          The extension saves pages to this library, as you. It stays connected until you sign it
          out.
        </p>
      </div>
      {state.error && (
        <p role="alert" className="type-small text-destructive">
          {state.error}
        </p>
      )}
      <Button type="button" onClick={connect} disabled={state.step === "connecting"}>
        <Plug /> {state.step === "connecting" ? "Connecting…" : "Connect"}
      </Button>
    </div>
  );
}
