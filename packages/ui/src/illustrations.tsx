import type { ReactNode } from "react";

/* Empty-state drawings: our own, no outside library (design-decisions.md,
   2026-12-13). Same 1.5px round line as the icons. Classes on the parts pick
   the token colours (see .ill rules in globals.css):
     (none) --ill-line   .f --ill-fill   .s --ill-soft
     .a --ill-accent     .af accent fill  .bg page colour
   Ported from design/prototype/illustrations.js. */

function Drawing({ children }: { children: ReactNode }) {
  return (
    <svg
      className="ill"
      viewBox="0 0 120 96"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const illustrations = {
  /** Empty Inbox: a clear tray, a tick above it */
  inbox: (
    <Drawing>
      <path className="s" d="M24 84h72" />
      <path className="f" d="M28 52l10-22h44l10 22v20a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4z" />
      <path d="M28 52h18l4 8h20l4-8h18" />
      <circle className="a" cx="60" cy="16" r="9" />
      <path className="a" d="M55.5 16l3 3 6-6" />
      <circle className="af" cx="22" cy="30" r="1.5" />
      <circle className="af" cx="99" cy="22" r="1.5" />
    </Drawing>
  ),
  /** No search results: an empty page under a magnifier */
  search: (
    <Drawing>
      <path className="s" d="M24 84h72" />
      <rect className="f" x="28" y="12" width="46" height="62" rx="4" />
      <path className="s" d="M36 26h26M36 36h20M36 46h14" strokeDasharray="2 4" />
      <circle className="bg" cx="76" cy="54" r="14" />
      <path className="a" d="M86 64l10 10" />
      <path className="s" d="M72 50l8 8M80 50l-8 8" />
    </Drawing>
  ),
  /** Review all done: a stack of cards, the top one ticked */
  review: (
    <Drawing>
      <path className="s" d="M24 84h72" />
      <rect
        className="s"
        x="36"
        y="18"
        width="52"
        height="38"
        rx="4"
        transform="rotate(-6 62 37)"
      />
      <rect className="f" x="30" y="30" width="60" height="44" rx="4" />
      <path className="a" d="M47 52l7 7 15-15" />
    </Drawing>
  ),
  /** Trash empty: a clean bin, lid lifted, a little shine */
  trash: (
    <Drawing>
      <path className="s" d="M24 84h72" />
      <path className="f" d="M40 42l3.5 35a4 4 0 0 0 4 3.5h25a4 4 0 0 0 4-3.5L80 42" />
      <path className="s" d="M53 50v22M67 50v22" />
      <g transform="rotate(-12 40 36)">
        <path d="M34 36h52" />
        <path d="M52 36v-4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" />
      </g>
      <path className="a" d="M90 34l6-3M92 42h7M88 26l3-5" />
    </Drawing>
  ),
  /** Offline: a crossed-out cloud, saves waiting below */
  offline: (
    <Drawing>
      <path className="s" d="M24 84h72" />
      <path className="f" d="M42 64h38a14 14 0 0 0 0-28h-2a20 20 0 0 0-38 6 11 11 0 0 0 2 22z" />
      <path d="M34 22l52 52" />
      <circle className="af" cx="52" cy="76" r="1.5" />
      <circle className="af" cx="60" cy="76" r="1.5" />
      <circle className="af" cx="68" cy="76" r="1.5" />
    </Drawing>
  ),
} as const;

export type IllustrationName = keyof typeof illustrations;
