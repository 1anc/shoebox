import type { LibraryBookmark } from "./types";

const where = {
  note: "In your note",
  description: "In the description",
  link: "In the link",
} as const;

/**
 * Why a search result matched when its title doesn't show it (spec 5.1):
 * "In the description: …employee **wikis**…". The database marks the matched
 * words with U+E000 (start) and U+E001 (end), characters no real text uses.
 */
export function MatchSnippet({ match }: { match: NonNullable<LibraryBookmark["match"]> }) {
  const parts = match.snippet.split(/(\uE000[^\uE001]*\uE001)/);
  return (
    <span data-testid="match-snippet" className="type-meta line-clamp-2 text-ink-3">
      <span className="text-ink-2">{where[match.field]}:</span>{" "}
      {parts.map((part, i) =>
        part.startsWith("\uE000") ? (
          <mark key={i} className="bg-transparent font-semibold text-ink">
            {part.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </span>
  );
}
