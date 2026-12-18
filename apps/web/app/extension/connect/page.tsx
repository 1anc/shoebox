import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import { Icon } from "@shoebox/ui/icon";
import { ConnectButton } from "./connect-button";

export const metadata: Metadata = { title: "Connect the extension · Shoebox" };

/**
 * Where the Vivaldi extension gets its sign-in (spec 10): The owner is signed in
 * here, presses Connect, and the extension takes it from this page.
 */
export default function ConnectExtensionPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-space-8 px-gutter">
      <div className="type-heading flex items-center gap-space-2">
        <span className="grid size-8 place-items-center rounded-sm bg-primary text-primary-foreground">
          <Icon icon={Bookmark} />
        </span>
        Shoebox
      </div>
      <ConnectButton />
    </main>
  );
}
