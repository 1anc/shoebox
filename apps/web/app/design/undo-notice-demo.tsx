"use client";

import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { UndoNotice } from "@shoebox/ui/shoebox/undo-notice";

/** The Undo notice, shown after something goes to Trash (spec 4.1). */
export function UndoNoticeDemo() {
  const [text, setText] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  return (
    <div className="flex items-center gap-space-3">
      <Button
        variant="outline"
        onClick={() => {
          setUndone(false);
          setText("“Bread” moved to Trash");
        }}
      >
        Show the Undo notice
      </Button>
      {undone ? <span className="type-small text-ink-3">Undone</span> : null}
      <UndoNotice text={text} onClose={() => setText(null)} onUndo={() => setUndone(true)} />
    </div>
  );
}
