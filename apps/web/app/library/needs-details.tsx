"use client";

import { CircleAlert, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Icon } from "@shoebox/ui/icon";
import { retryDetails } from "./actions";
import type { LibraryBookmark } from "./types";

/**
 * The "needs details" banner on the Details tab (spec 2.3; prototype: the
 * bookmark page's warning box), with Retry now.
 */
export function NeedsDetails({ bookmark: b }: { bookmark: LibraryBookmark }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const reddit = b.type === "reddit";

  function retry() {
    setFailed(false);
    startTransition(async () => {
      const { ok } = await retryDetails(b.id);
      if (!ok) setFailed(true);
      router.refresh();
    });
  }

  return (
    <div
      role="status"
      className="flex flex-col gap-space-2 rounded-md border border-warning p-space-3"
    >
      <div className="type-body flex items-center gap-space-2 font-semibold">
        <Icon icon={CircleAlert} size="sm" className="text-warning" />
        We couldn&rsquo;t read this page yet
      </div>
      <p className="type-meta text-ink-2">
        {reddit
          ? "Reddit often stops servers reading its posts, so the title comes from the link for now. The post and its comments are filled in later from your phone or Vivaldi."
          : "Tried after 1 minute, 10 minutes and 1 hour. It tries again once a day for 7 days. Some sites block automatic reading."}
      </p>
      {failed ? (
        <p className="type-meta text-destructive">Couldn&rsquo;t start a retry. Try again.</p>
      ) : null}
      <div>
        <Button size="sm" onClick={retry} disabled={pending}>
          <Icon icon={RotateCcw} size="sm" />
          {pending ? "Retrying…" : "Retry now"}
        </Button>
      </div>
    </div>
  );
}
