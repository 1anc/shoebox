"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { Button } from "@shoebox/ui/components/button";
import { EmptyState } from "@shoebox/ui/empty-state";

/**
 * Shown in place of the list when loading it failed, for example when the
 * database took too long. Without it the list stayed faded with no answer.
 * The sidebar stays, and "Try again" loads the list once more.
 */
export default function ListError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  return (
    <main className="px-gutter">
      <EmptyState
        drawing="search"
        title="Couldn't load this list"
        text="The library took too long to answer. Try again in a moment."
        action={
          <Button
            variant="secondary"
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            Try again
          </Button>
        }
      />
    </main>
  );
}
