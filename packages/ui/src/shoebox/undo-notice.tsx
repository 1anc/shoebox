"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../components/button";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

/** How long an Undo notice stays on screen. */
export const UNDO_SECONDS = 15;

/** A button on a notice: slim, with a taller invisible area to touch (48 px). */
function NoticeButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className="relative text-surface after:absolute after:inset-x-0 after:-inset-y-space-2 hover:bg-surface/15 hover:text-surface"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** A notice that stays until the owner chooses, such as "Not saved: …" with Details and Save now. */
export type Choice = { text: string; actions: { label: string; onClick: () => void }[] };

/**
 * A short notice at the bottom of the screen after something went to Trash,
 * with Undo (spec 4.1, design-decisions.md: "undo toast"). It closes itself
 * after 15 seconds, but waits while the pointer or keyboard focus is on it;
 * screen readers hear it when it appears. While a change is late, `waiting`
 * adds a line that stays until it is settled, and once the owner has to
 * decide about it, `choice` stays when nothing else is shown (Issue #168). One
 * place for all of them, so there are never two notices.
 */
export function UndoNotice({
  text,
  waiting = null,
  choice = null,
  seconds = UNDO_SECONDS,
  onUndo,
  onClose,
  className,
}: {
  /** What just happened, such as "“Bread” moved to Trash". Null hides the notice. */
  text: string | null;
  /** Such as "Not saved yet. Trying again…". */
  waiting?: string | null;
  choice?: Choice | null;
  seconds?: number;
  /** Leave out for a notice without Undo, such as "Couldn't …". */
  onUndo?: () => void;
  onClose: () => void;
  className?: string;
}) {
  const [held, setHeld] = useState(false);
  // A new notice starts unheld. (Pressing Undo focuses the button, and the
  // notice disappears without a blur, which would otherwise keep the next
  // notice on screen for good.)
  const [shownText, setShownText] = useState(text);
  if (shownText !== text) {
    setShownText(text);
    setHeld(false);
  }
  useEffect(() => {
    if (!text || held) return;
    const timer = setTimeout(onClose, seconds * 1000);
    return () => clearTimeout(timer);
  }, [text, held, seconds, onClose]);

  const bar =
    "type-control flex items-center gap-x-space-3 rounded-md bg-ink py-space-1 pr-space-1 pl-space-4 text-surface shadow-sm";
  return (
    <div
      role="status"
      aria-live="polite"
      // Lists leave room at their end while a notice stays (the web app's globals.css).
      data-notice-stays={waiting || choice ? "" : undefined}
      className={cn(
        // Centred between both edges and as wide as its text, so a short
        // message doesn't wrap onto three lines on a narrow phone.
        "fixed inset-x-space-4 bottom-space-4 z-(--z-toast) mx-auto w-fit",
        !text && !waiting && !choice && "sr-only",
        // A question never sits on top of a dialog that is open.
        !text && !waiting && "[body:has([role=dialog][data-state=open])_&]:invisible",
        className,
      )}
    >
      {!text && !waiting && choice ? (
        <div className={cn(bar, "max-w-lg flex-wrap justify-end")}>
          <span className="line-clamp-3 min-w-0 grow py-space-2 pr-space-3 wrap-anywhere">
            {choice.text}
          </span>
          <span className="flex">
            {choice.actions.map((a) => (
              <NoticeButton key={a.label} onClick={a.onClick}>
                {a.label}
              </NoticeButton>
            ))}
          </span>
        </div>
      ) : null}
      {text || waiting ? (
        <div
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className={bar}
        >
          <span className={cn("flex min-w-0 flex-col", !onUndo && "py-space-2 pr-space-3")}>
            {text ? <span>{text}</span> : null}
            {waiting ? (
              <span className={cn("flex items-center gap-space-2", text && "type-small")}>
                <Icon
                  icon={LoaderCircle}
                  size="sm"
                  className="shrink-0 animate-spin motion-reduce:animate-none"
                />
                {waiting}
              </span>
            ) : null}
          </span>
          {text && onUndo ? (
            <NoticeButton
              onClick={() => {
                onUndo();
                onClose();
              }}
            >
              Undo
            </NoticeButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
