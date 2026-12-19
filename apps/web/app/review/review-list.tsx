"use client";

import { buildTree, flatten } from "@shoebox/core/organize";
import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@shoebox/ui/components/button";
import { EmptyState } from "@shoebox/ui/empty-state";
import { SegmentedControl } from "@shoebox/ui/shoebox/segmented-control";
import { Icon } from "@shoebox/ui/icon";
import { SuggestionChip } from "@shoebox/ui/shoebox/suggestion-chip";
import { typeIcon } from "@shoebox/ui/shoebox/type-icon";
import { UndoNotice } from "@shoebox/ui/shoebox/undo-notice";
import { categoryIcon } from "../library/category-icon";
import { useFrame } from "../library/frame";
import { approveSuggestions, skipSuggestions, undoApprovals } from "./actions";
import { IconReview } from "./icon-review";
import type { IconReviewItem, ReviewItem, ReviewSuggestion } from "./load";

type Decision = "approved" | "skipped";
type Undo = { text: string; ids: string[]; decision: Decision };

/**
 * Review (spec 4.4, design-decisions.md "Review"): one compact row per
 * bookmark, with its suggestions as chips with ✓ and ✗ and the AI's reason
 * in small grey text. Nothing changes until the owner approves, and every
 * decision has Undo.
 */
export function ReviewList({
  items,
  icons = [],
}: {
  items: ReviewItem[];
  icons?: IconReviewItem[];
}) {
  const [tab, setTab] = useState<"categories" | "icons">(
    items.length || !icons.length ? "categories" : "icons",
  );
  const { categories } = useFrame();
  const router = useRouter();
  const [decided, setDecided] = useState<Record<string, Decision>>({});
  const [undo, setUndo] = useState<Undo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();

  const paths = useMemo(
    () => new Map(flatten(buildTree(categories)).map((n) => [n.category.id, n])),
    [categories],
  );
  // Suggestions for a category that has gone to Trash are left out.
  const shown = items
    .map((item) => ({
      ...item,
      suggestions: item.suggestions.filter(
        (s) => (s.categoryId ? paths.has(s.categoryId) : true) || s.newName,
      ),
    }))
    .filter((item) => item.suggestions.length);
  const pending = shown.flatMap((i) => i.suggestions).filter((s) => !decided[s.id]);

  function label(s: ReviewSuggestion): { text: string; path: string } {
    if (s.newName) {
      const parent = s.newParentId ? paths.get(s.newParentId)?.path : undefined;
      return { text: s.newName, path: parent ? `${parent} › ${s.newName}` : s.newName };
    }
    const node = paths.get(s.categoryId ?? "");
    return { text: node?.category.name ?? "", path: node?.path ?? "" };
  }

  function decide(ids: string[], decision: Decision, text: string) {
    setError(null);
    setDecided((d) => ({ ...d, ...Object.fromEntries(ids.map((id) => [id, decision])) }));
    startBusy(async () => {
      const result: { ok: boolean; error?: string; done?: string[] } =
        decision === "approved" ? await approveSuggestions(ids) : await skipSuggestions(ids);
      const done = decision === "approved" ? (result.done ?? []) : result.ok ? ids : [];
      if (!result.ok) {
        setError(result.error ?? "Something went wrong. Try again.");
        // Put back the ones that didn't go through.
        setDecided((d) => {
          const next = { ...d };
          for (const id of ids) if (!done.includes(id)) delete next[id];
          return next;
        });
      }
      if (done.length) setUndo({ text, ids: done, decision });
    });
  }

  function undoLast(u: Undo) {
    setDecided((d) => {
      const next = { ...d };
      for (const id of u.ids) delete next[id];
      return next;
    });
    startBusy(async () => {
      const result =
        u.decision === "approved"
          ? await undoApprovals(u.ids)
          : await skipSuggestions(u.ids, false);
      if (!result.ok) setError(result.error);
      router.refresh();
    });
  }

  return (
    <main className="min-h-dvh lg:h-dvh lg:overflow-y-auto">
      <header className="flex h-bar items-center gap-space-2 px-gutter">
        <h1 className="type-page min-w-0 flex-1 truncate">Review</h1>
        {tab === "categories" && pending.length > 1 ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              decide(
                pending.map((s) => s.id),
                "approved",
                `Approved ${pending.length} suggestions`,
              )
            }
          >
            <CheckCheck /> Approve all {pending.length}
          </Button>
        ) : null}
      </header>
      <p className="type-small px-gutter pb-space-3 text-ink-2">
        AI suggestions wait here. Nothing changes until you approve, and AI never moves or removes a
        bookmark.
      </p>
      {icons.length ? (
        <div className="px-gutter pb-space-3">
          <SegmentedControl
            label="Suggestions to review"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "categories", label: `Categories ${pending.length}` },
              { value: "icons", label: `Icons ${icons.length}` },
            ]}
          />
        </div>
      ) : null}
      {tab === "icons" ? (
        <IconReview items={icons} />
      ) : (
        <>
          {error ? (
            <p role="alert" className="type-small px-gutter pb-space-3 text-destructive">
              {error}
            </p>
          ) : null}
          {shown.length ? (
            <ul aria-label="Suggestions">
              {shown.map((item) => {
                const done = item.suggestions.every((s) => decided[s.id]);
                return (
                  <li
                    key={item.bookmarkId}
                    data-done={done || undefined}
                    className="flex items-start gap-space-3 border-b px-gutter py-space-3"
                  >
                    <span className="grid size-thumb shrink-0 place-items-center rounded-sm bg-surface-2 text-ink-3">
                      <Icon icon={typeIcon[item.type]} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-space-2">
                      <span className="type-title truncate">{item.title}</span>
                      <div className="flex flex-wrap items-center gap-x-space-2 gap-y-space-1">
                        {item.suggestions.map((s) => {
                          const { text, path } = label(s);
                          return (
                            <SuggestionChip
                              key={s.id}
                              label={text}
                              title={path}
                              isNew={Boolean(s.newName)}
                              icon={
                                s.categoryId
                                  ? categoryIcon(paths.get(s.categoryId)?.category.icon)
                                  : undefined
                              }
                              state={decided[s.id] ?? "pending"}
                              disabled={busy}
                              onApprove={() =>
                                decide(
                                  [s.id],
                                  "approved",
                                  s.newName
                                    ? `Created “${text}” and added the bookmark`
                                    : `Added to “${text}”`,
                                )
                              }
                              onSkip={() => decide([s.id], "skipped", "Skipped")}
                            />
                          );
                        })}
                        <span className="type-meta basis-full text-ink-3">
                          {item.suggestions
                            .map((s) => s.reason)
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {pending.length ? null : (
            <EmptyState
              drawing="review"
              title="All reviewed"
              text="New suggestions show up here as bookmarks get processed."
            />
          )}
          <UndoNotice
            text={undo?.text ?? null}
            onUndo={() => undo && undoLast(undo)}
            onClose={() => setUndo(null)}
          />
        </>
      )}
    </main>
  );
}
