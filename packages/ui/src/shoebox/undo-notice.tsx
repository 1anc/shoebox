"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../components/button";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

/** How long an Undo notice stays on screen. */
export const UNDO_SECONDS = 15;

/** Where every notice sits: centred, at the bottom. */
const PLACE =
  // Centred between both edges and as wide as its text, so a short
  // message doesn't wrap onto three lines on a narrow phone.
  "fixed inset-x-space-4 bottom-space-4 z-(--z-toast) mx-auto w-fit";
const BAR =
  "type-control flex items-center gap-x-space-3 rounded-md bg-ink py-space-1 pr-space-1 pl-space-4 text-surface shadow-sm";

/** A button on a notice. */
function NoticeButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-surface hover:bg-surface/15 hover:text-surface"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/**
 * A notice that stays until the owner chooses, such as "Not saved: … Details,
 * Save now" (Issue #168). Same place and look as the Undo notice; show one of
 * the two at a time.
 */
export function ChoiceNotice({
  text,
  actions,
  className,
}: {
  text: string;
  actions: { label: string; onClick: () => void }[];
  className?: string;
}) {
  return (
    <div role="status" className={cn(PLACE, className)}>
      <div className={cn(BAR, "max-w-lg flex-wrap justify-end")}>
        <span className="line-clamp-3 min-w-0 flex-1 basis-52 py-space-2 wrap-anywhere">
          {text}
        </span>
        <span className="flex">
          {actions.map((a) => (
            <NoticeButton key={a.label} onClick={a.onClick}>
              {a.label}
            </NoticeButton>
          ))}
        </span>
      </div>
    </div>
  );
}

/**
 * A short notice at the bottom of the screen after something went to Trash,
 * with Undo (spec 4.1, design-decisions.md: "undo toast"). It closes itself
 * after 15 seconds, but waits while the pointer or keyboard focus is on it;
 * screen readers hear it when it appears. While a change is late, `waiting`
 * adds a line that stays until it is settled (Issue #168).
 */
export function UndoNotice({
  text,
  waiting = null,
  seconds = UNDO_SECONDS,
  onUndo,
  onClose,
  className,
}: {
  /** What just happened, such as "“Bread” moved to Trash". Null hides the notice. */
  text: string | null;
  /** Such as "Not saved yet. Trying again…". */
  waiting?: string | null;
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

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(PLACE, !text && !waiting && "sr-only", className)}
    >
      {text || waiting ? (
        <div
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className={BAR}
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
