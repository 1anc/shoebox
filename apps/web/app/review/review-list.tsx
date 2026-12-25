"use client";

import { buildTree, flatten } from "@shoebox/core/organize";
import { CheckCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { EmptyState } from "@shoebox/ui/empty-state";
import { SegmentedControl } from "@shoebox/ui/shoebox/segmented-control";
import { Icon } from "@shoebox/ui/icon";
import { SuggestionChip } from "@shoebox/ui/shoebox/suggestion-chip";
import { typeIcon } from "@shoebox/ui/shoebox/type-icon";
import { categoryIcon } from "../library/category-icon";
import { useFrame } from "../library/frame";
import { send } from "../library/outbox-browser";
import { useStays } from "../library/stays";
import { useTell, useUndo } from "../library/undo";
import { IconReview } from "./icon-review";
import type { IconReviewItem, ReviewItem, ReviewSuggestion } from "./load";

type Decision = "approved" | "skipped";
const NOTHING_DECIDED: Record<string, Decision> = {};

const many = (ids: string[]) => (ids.length === 1 ? "a suggestion" : `${ids.length} suggestions`);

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
  const say = useUndo();
  const [decided, setDecided] = useStays("review", NOTHING_DECIDED);
  const tell = useTell();
  const [error, setError] = useState<string | null>(null);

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

  /** The bookmark and category of each, so later changes to those wait their turn. */
  const linksOf = (ids: string[]) =>
    items.flatMap((item) =>
      item.suggestions
        .filter((s) => ids.includes(s.id))
        .map((s) => ({ bookmark_id: item.bookmarkId, category_id: s.categoryId })),
    );

  async function decide(ids: string[], decision: Decision, text: string) {
    setError(null);
    setDecided((d) => ({ ...d, ...Object.fromEntries(ids.map((id) => [id, decision])) }));
    const result: { ok: boolean; error?: string; done?: string[] } =
      decision === "approved"
        ? await send(`Approve ${many(ids)}`, "approveSuggestions", ids, linksOf(ids))
        : await send(`Skip ${many(ids)}`, "skipSuggestions", ids);
    const done = decision === "approved" ? (result.done ?? []) : result.ok ? ids : [];
    if (!result.ok) {
      tell(result.error ?? "Something went wrong. Try again.", setError);
      // Put back the ones that didn't go through.
      setDecided((d) => {
        const next = { ...d };
        for (const id of ids) if (!done.includes(id)) delete next[id];
        return next;
      });
    }
    if (done.length) say({ text, back: () => undo(done, decision) });
  }

  // The Undo notice reports a failed Undo itself.
  async function undo(ids: string[], was: Decision) {
    const mark = (to: Decision | null) =>
      setDecided((d) => {
        const next = { ...d };
        for (const id of ids)
          if (to) next[id] = to;
          else delete next[id];
        return next;
      });
    mark(null);
    const result =
      was === "approved"
        ? await send(`Undo approving ${many(ids)}`, "undoApprovals", ids, linksOf(ids))
        : await send(`Undo skipping ${many(ids)}`, "skipSuggestions", ids, false);
    if (!result.ok) mark(was);
    return result;
  }

  return (
    <main className="min-h-dvh lg:h-dvh lg:overflow-y-auto">
      <header className="flex h-bar items-center gap-space-2 px-gutter">
        <h1 className="type-page min-w-0 flex-1 truncate">Review</h1>
        {tab === "categories" && pending.length > 1 ? (
          <Button
            size="sm"
            variant="secondary"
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
        </>
      )}
    </main>
  );
}
