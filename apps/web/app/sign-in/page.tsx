import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Icon } from "@shoebox/ui/icon";
import { quickSignInEmail } from "@/lib/preview/quick-sign-in";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Shoebox" };

/** The sign-in screen (spec 1c and 10). */
export default async function SignInPage() {
  // Read when the page is asked for, not at build time, so a change to the
  // setting needs no new build. Set on Vercel previews only (Issue #119).
  await connection();
  const quickEmail = quickSignInEmail();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-space-8 px-gutter">
      <div className="type-heading flex items-center gap-space-2">
        <span className="grid size-8 place-items-center rounded-sm bg-primary text-primary-foreground">
          <Icon icon={Bookmark} />
        </span>
        Shoebox
      </div>
      <SignInForm quickEmail={quickEmail} />
    </main>
  );
}
