"use client";

import { Smartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { connectPhone } from "./actions";

type State = { step: "idle" | "connecting" | "sent"; link?: string; error?: string };

/** Opens the Android app with a one-time sign-in (spec 10). */
export function ConnectPhoneButton() {
  const [state, setState] = useState<State>({ step: "idle" });

  async function connect() {
    setState({ step: "connecting" });
    const result = await connectPhone();
    if ("error" in result) return setState({ step: "idle", error: result.error });
    setState({ step: "sent", link: result.link });
    window.location.href = result.link;
  }

  return (
    <div className="flex flex-col gap-space-4">
      <div>
        <h1 className="type-page">Connect the phone app</h1>
        <p className="type-body text-ink-3">
          The Shoebox app saves what you share to this library, as you. Open this page on the phone
          with the app installed.
        </p>
      </div>
      {state.error && (
        <p role="alert" className="type-small text-destructive">
          {state.error}
        </p>
      )}
      {state.step === "sent" && (
        <div className="flex flex-col gap-space-2">
          <p role="status" className="type-small text-ink-3">
            Opening the Shoebox app… If nothing happens, tap the button below. Check the app is
            installed if it still doesn&apos;t open.
          </p>
          <Button asChild variant="outline">
            {/* The browser may block opening the app without a fresh tap. */}
            <a href={state.link}>Open the Shoebox app</a>
          </Button>
        </div>
      )}
      <Button type="button" onClick={connect} disabled={state.step === "connecting"}>
        <Smartphone /> {state.step === "connecting" ? "Connecting…" : "Connect"}
      </Button>
    </div>
  );
}
