"use client";

import { Mail, MailCheck, Zap } from "lucide-react";
import { startTransition, useActionState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Input } from "@shoebox/ui/components/input";
import { Label } from "@shoebox/ui/components/label";
import { Icon } from "@shoebox/ui/icon";
import { quickSignIn, sendLink, type SignInState } from "./actions";

/**
 * Sign-in (spec 10): Shoebox emails a sign-in link. The 6-digit code for the
 * phone app comes back once Shoebox has its own email sender (Issue #63).
 */
export function SignInForm({ quickEmail }: { quickEmail?: string | null }) {
  const [sent, send, sending] = useActionState<SignInState, FormData>(sendLink, {});

  if (!sent.sentTo) {
    const state = sent;
    return (
      <form action={send} className="flex flex-col gap-space-4">
        <div>
          <h1 className="type-page">Sign in</h1>
          <p className="type-body text-ink-3">No password. We email you a sign-in link.</p>
        </div>
        {quickEmail ? <QuickSignIn email={quickEmail} /> : null}
        <div className="flex flex-col gap-space-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            defaultValue={state.typed}
            required
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "sign-in-error" : undefined}
          />
        </div>
        <Problem text={state.error} />
        <Button type="submit" disabled={sending}>
          <Mail /> {sending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-space-4">
      <div className="flex flex-col gap-space-2">
        <Icon icon={MailCheck} className="text-ink-3" />
        <h1 className="type-page">Check your email</h1>
        <p className="type-body text-ink-3">
          We sent a sign-in link to <b className="text-ink">{sent.sentTo}</b>. Open it in this
          browser. You stay signed in after that.
        </p>
      </div>
      <Button type="button" variant="ghost" onClick={() => window.location.reload()}>
        Use a different email
      </Button>
    </div>
  );
}

/**
 * Previews only (Issue #119): signs in to the staging database with no email.
 * Its own button, not a form, because it sits inside the email form.
 */
function QuickSignIn({ email }: { email: string }) {
  const [state, signIn, signingIn] = useActionState<SignInState>(quickSignIn, {});
  return (
    <div className="flex flex-col gap-space-2 border-b border-line pb-space-4">
      <Button
        type="button"
        variant="secondary"
        disabled={signingIn}
        onClick={() => startTransition(signIn)}
      >
        <Zap /> {signingIn ? "Signing in…" : "Quick sign-in (preview only)"}
      </Button>
      <p className="type-small text-ink-3">
        Test database, as <b className="text-ink">{email}</b>. No email needed.
      </p>
      {state.error ? (
        <p role="alert" className="type-small text-destructive">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}

function Problem({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p id="sign-in-error" role="alert" className="type-small text-destructive">
      {text}
    </p>
  );
}
