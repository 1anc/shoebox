import { Archive, ExternalLink, Frame } from "lucide-react";
import { Button } from "@shoebox/ui/components/button";
import { EmptyState } from "@shoebox/ui/empty-state";
import type { LibraryBookmark } from "./types";

/**
 * The Page tab: the live site inside the app (spec 6.1). A site that refuses
 * to be shown in a frame gets the fallback straight away, never an empty
 * frame (VIEW-1). The frame is sandboxed (architecture pattern 11).
 * The fallback offers the Saved copy tab and a new tab (design-decisions.md).
 */
export function PageTab({
  bookmark: b,
  onShowCopy,
}: {
  bookmark: LibraryBookmark;
  onShowCopy: () => void;
}) {
  if (!b.canFrame) {
    return (
      <EmptyState
        icon={Frame}
        title={`${b.site} can't be shown here`}
        text="The site blocks being shown inside other apps. The Android app can always show it."
        action={
          <div className="mt-space-2 flex gap-space-2">
            <Button size="sm" variant="outline" onClick={onShowCopy}>
              <Archive /> Saved copy
            </Button>
            <Button size="sm" asChild>
              <a href={b.url} target="_blank" rel="noreferrer">
                <ExternalLink /> Open in new tab
              </a>
            </Button>
          </div>
        }
      />
    );
  }
  return (
    <iframe
      src={b.url}
      title={`${b.site}: ${b.title}`}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="min-h-0 w-full flex-1 border-0 bg-white"
    />
  );
}
