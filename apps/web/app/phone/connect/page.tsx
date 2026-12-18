import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import { Icon } from "@shoebox/ui/icon";
import { ConnectPhoneButton } from "./connect-button";

export const metadata: Metadata = { title: "Connect the phone app · Shoebox" };

/**
 * Where the Android app gets its sign-in (spec 10): The owner opens this page in
 * Chrome on their phone, where they are signed in, and taps Connect.
 */
export default function ConnectPhonePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-space-8 px-gutter">
      <div className="type-heading flex items-center gap-space-2">
        <span className="grid size-8 place-items-center rounded-sm bg-primary text-primary-foreground">
          <Icon icon={Bookmark} />
        </span>
        Shoebox
      </div>
      <ConnectPhoneButton />
    </main>
  );
}
