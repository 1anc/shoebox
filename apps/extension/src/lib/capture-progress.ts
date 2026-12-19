/**
 * How far a Reddit capture in a tab has got (spec 3, capture route 1), kept
 * in the browser's session storage under `capture:<tabId>`, so the toolbar
 * ring and the popup show it even after Vivaldi restarts the background.
 */
export type CaptureStatus =
  | {
      state: "saving";
      loaded: number;
      total: number | null;
      cap: number;
      at: number;
      /** How far through its time limit the capture is, from 0 to 1. */
      timeUsed?: number;
    }
  | { state: "done"; kept: number; total: number | null }
  | { state: "failed"; reason: "unreadable" | "not-sent" };

export const captureKey = (tabId: number) => `capture:${tabId}`;

/**
 * Whether a capture is still under way: it sends progress every few seconds,
 * so one silent for half a minute has stopped (the tab's script was cut off).
 */
export const isCapturing = (status: CaptureStatus | undefined | null, now = Date.now()) =>
  status?.state === "saving" && now - status.at < 30_000;

/**
 * How full the ring is, from 0 to 1. A capture stops at the comment cap, at
 * Reddit's total, or when its time runs out, whichever comes first, so the
 * ring follows whichever is furthest along (it jumped from a third to done
 * when only the count was used, Dec 19). Never quite full until it's done,
 * so a full ring always means "done".
 */
export function ringFraction(
  loaded: number,
  total: number | null,
  cap: number,
  timeUsed = 0,
): number {
  const target = Math.min(total && total > 0 ? total : cap, cap);
  return Math.min(0.95, Math.max(0.05, loaded / target, timeUsed));
}

const count = (n: number) => n.toLocaleString("en-GB");

/** The toolbar button's hover text while a capture runs or after it's done. */
export function captureTitle(status: CaptureStatus): string {
  switch (status.state) {
    case "saving":
      return status.total
        ? `Shoebox: saving comments, ${count(status.loaded)} of ${count(status.total)}`
        : `Shoebox: saving comments, ${count(status.loaded)} so far`;
    case "done":
      return status.total && status.kept < status.total
        ? `Shoebox: saved, with ${count(status.kept)} of ${count(status.total)} comments`
        : `Shoebox: saved, with ${count(status.kept)} comments`;
    case "failed":
      return "Shoebox: saved, but the comments couldn't be saved";
  }
}

/** The popup's line about the comments, in plain words. */
export function describeCapture(status: CaptureStatus): string {
  switch (status.state) {
    case "saving":
      return status.total
        ? `Saving comments: ${count(status.loaded)} of ${count(status.total)}. Keep this tab open.`
        : `Saving comments: ${count(status.loaded)} so far. Keep this tab open.`;
    case "done":
      // Reddit's own count can be lower than what loaded (it leaves some out).
      return status.total && status.kept < status.total
        ? `Saved ${count(status.kept)} of ${count(status.total)} comments.`
        : `Saved ${count(status.kept)} comments.`;
    case "failed":
      return status.reason === "unreadable"
        ? "Couldn't read the comments on this page."
        : "Couldn't send the comments to Shoebox. Save the post again to retry.";
  }
}

/**
 * The toolbar icon with a progress ring drawn around it, at one size. Done
 * in the background with OffscreenCanvas, because the toolbar takes only
 * pictures, not CSS.
 */
export function drawRing(
  icon: ImageBitmap,
  size: number,
  fraction: number,
  colour: string,
): ImageData {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  const line = Math.max(2, Math.round(size / 8));
  // The logo becomes a circle that meets the ring, with no gap between
  // (the owner's choice): its square tile, clipped to the ring's inside.
  const inner = size / 2 - line;
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, inner, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(icon, size / 2 - inner, size / 2 - inner, inner * 2, inner * 2);
  ctx.restore();
  const radius = size / 2 - line / 2;
  ctx.lineWidth = line;
  ctx.strokeStyle = "rgba(128, 128, 128, 0.35)";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fraction);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}
