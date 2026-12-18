"use client";

import { useEffect, useState } from "react";
import { Archive, Clock, ExternalLink } from "lucide-react";
import type { SavedCopy } from "@shoebox/core/archive";
import { Button } from "@shoebox/ui/components/button";
import { EmptyState } from "@shoebox/ui/empty-state";
import { loadSavedCopy } from "./copy-actions";
import type { LibraryBookmark } from "./types";

/**
 * The Saved copy tab (spec 6.1, 8.3): the page as it looked when saved, from
 * a short-lived R2 link. The frame allows no scripts and keeps the copy away
 * from Shoebox's own pages (architecture pattern 11); links in the copy open
 * in a new tab.
 */
export function SavedCopyTab({ bookmark: b }: { bookmark: LibraryBookmark }) {
  const [copy, setCopy] = useState<SavedCopy | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    loadSavedCopy(b.id).then(
      (result) => current && setCopy(result),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [b.id]);

  if (failed)
    return (
      <EmptyState
        icon={Archive}
        title="The saved copy couldn't be loaded"
        text="Try again in a moment."
      />
    );
  if (!copy)
    return (
      <p className="sr-only" role="status">
        Loading the saved copy
      </p>
    );
  if (copy.state === "coming") {
    return (
      <EmptyState
        icon={Clock}
        title="The saved copy is on its way"
        text="Copies of new saves are made every few hours."
      />
    );
  }
  if (copy.state === "failed") {
    return <EmptyState icon={Archive} title="No saved copy" text={copy.error} />;
  }
  if (copy.state === "none") {
    return <EmptyState icon={Archive} title="No saved copy yet" />;
  }
  const href = `/copy/${b.id}`;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-space-2 px-space-3 py-space-1 type-small text-ink-2">
        <span>Saved {formatDay(copy.capturedAt)}</span>
        <Button variant="ghost" size="sm" asChild className="ml-auto">
          <a href={href} target="_blank" rel="noreferrer">
            <ExternalLink /> Open in new tab
          </a>
        </Button>
      </div>
      <iframe
        src={href}
        title={`Saved copy: ${b.title}`}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        className="min-h-0 w-full flex-1 border-0 bg-white"
      />
    </div>
  );
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
