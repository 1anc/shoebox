"use client";

import { useEffect, useState } from "react";
import { Button } from "../components/button";
import { cn } from "../lib/utils";

/** How long an Undo notice stays on screen. */
export const UNDO_SECONDS = 15;

/**
 * A short notice at the bottom of the screen after something went to Trash,
 * with Undo (spec 4.1, design-decisions.md: "undo toast"). It closes itself
 * after 15 seconds, but waits while the pointer or keyboard focus is on it;
 * screen readers hear it when it appears.
 */
export function UndoNotice({
  text,
  onUndo,
  onClose,
  className,
}: {
  /** What just happened, such as "“Bread” moved to Trash". Null hides the notice. */
  text: string | null;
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
    const timer = setTimeout(onClose, UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [text, held, onClose]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        // Centred between both edges and as wide as its text, so a short
        // message doesn't wrap onto three lines on a narrow phone.
        "fixed inset-x-space-4 bottom-space-4 z-(--z-toast) mx-auto w-fit",
        !text && "sr-only",
        className,
      )}
    >
      {text ? (
        <div
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="type-control flex items-center gap-space-3 rounded-md bg-ink py-space-1 pr-space-1 pl-space-4 text-surface shadow-sm"
        >
          <span className={cn(!onUndo && "py-space-2 pr-space-3")}>{text}</span>
          {onUndo ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-surface hover:bg-surface/15 hover:text-surface"
              onClick={() => {
                onUndo();
                onClose();
              }}
            >
              Undo
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
