/**
 * How many changes are still on their way to the server. While any are, the
 * browser asks "Leave page?" before the page closes or reloads, so a change
 * shown on screen is never lost (the owner, 2026-12-19). Shared by every
 * change the outbox sends (outbox-browser.ts) and by the Undo notice's Undo
 * and delayed changes (undo.tsx), such as Empty Trash once its notice has gone.
 */
let onTheirWay = 0;

function askBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  // Older browsers need this as well to show the question.
  event.returnValue = "";
}

/** Runs a server call, asking before the page goes until it has answered. */
export async function whileSaving<T>(call: () => Promise<T>): Promise<T> {
  onTheirWay += 1;
  if (onTheirWay === 1) window.addEventListener("beforeunload", askBeforeLeaving);
  try {
    return await call();
  } finally {
    onTheirWay -= 1;
    if (onTheirWay === 0) window.removeEventListener("beforeunload", askBeforeLeaving);
  }
}
