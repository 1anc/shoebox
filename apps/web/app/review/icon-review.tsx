"use client";

import { buildTree, flatten } from "@shoebox/core/organize";
import { useState, useTransition } from "react";
import { Button } from "@shoebox/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@shoebox/ui/components/dialog";
import { EmptyState } from "@shoebox/ui/empty-state";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { IconPicker } from "@shoebox/ui/shoebox/icon-picker";
import { iconByName } from "@shoebox/ui/shoebox/icon-search";
import { useFrame } from "../library/frame";
import { useRecentIcons } from "../library/use-recent-icons";
import { send } from "../library/outbox-browser";
import { useUndo } from "../library/undo";
import type { IconReviewItem } from "./load";

type Done = { outcome: "approved" | "rejected"; icon: string; before: string };

/**
 * Review's Icons tab (spec 4.2): one row per category with the AI's icon,
 * Approve, or Change to pick another in the icon picker. Both show Undo.
 */
export function IconReview({ items }: { items: IconReviewItem[] }) {
  const { categories } = useFrame();
  const nodes = new Map(flatten(buildTree(categories)).map((n) => [n.category.id, n]));
  const [done, setDone] = useState<Record<string, Done>>({});
  const say = useUndo();
  const [changing, setChanging] = useState<IconReviewItem | null>(null);
  const [picked, setPicked] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const [recentIcons, rememberIcon] = useRecentIcons();

  // Categories that have gone to Trash are left out.
  const shown = items.filter((i) => nodes.has(i.categoryId));
  const waiting = shown.filter((i) => !done[i.id]);

  function decide(item: IconReviewItem, icon: string, outcome: Done["outcome"]) {
    const node = nodes.get(item.categoryId);
    if (!node) return;
    const before = node.category.icon;
    setError(null);
    const now = { outcome, icon, before };
    setDone((d) => ({ ...d, [item.id]: now }));
    startBusy(async () => {
      const result = await send(
        `Change the icon of “${node.category.name}”`,
        "decideIcon",
        item.id,
        item.categoryId,
        icon,
        outcome,
      );
      if (!result.ok) {
        setError(result.error);
        setDone((all) => without(all, item.id));
        return;
      }
      rememberIcon(icon);
      say({
        text: `Icon set for “${node.category.name}”`,
        back: async () => {
          setDone((all) => without(all, item.id));
          const back = await send(
            `Change the icon of “${node.category.name}” back`,
            "decideIcon",
            item.id,
            item.categoryId,
            before,
            "undo",
          );
          if (!back.ok) setDone((d) => ({ ...d, [item.id]: now }));
          return back;
        },
      });
    });
  }

  return (
    <>
      {error ? (
        <p role="alert" className="type-small px-gutter pb-space-3 text-destructive">
          {error}
        </p>
      ) : null}
      {shown.length ? (
        <ul aria-label="Icon suggestions">
          {shown.map((item) => {
            const node = nodes.get(item.categoryId)!;
            const d = done[item.id];
            return (
              <li
                key={item.id}
                className="flex items-center gap-space-3 border-b px-gutter py-space-3"
              >
                <span
                  className={cn(
                    "grid size-thumb shrink-0 place-items-center rounded-md border",
                    d
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-dashed border-ai bg-ai-soft text-ink",
                  )}
                >
                  <Icon icon={iconByName(d?.icon ?? item.icon)} size="lg" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="type-title truncate" title={node.path}>
                    {node.category.name}
                  </span>
                  <span className="type-meta truncate text-ink-3">{item.reason}</span>
                </span>
                {d ? (
                  <span className="type-meta text-ink-2">
                    {d.outcome === "approved" ? "Approved" : "Changed"}
                  </span>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Change icon for ${node.category.name}`}
                      onClick={() => {
                        setPicked(item.icon);
                        setChanging(item);
                      }}
                    >
                      Change
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      aria-label={`Approve icon for ${node.category.name}`}
                      onClick={() => decide(item, item.icon, "approved")}
                    >
                      Approve
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {waiting.length ? null : (
        <EmptyState
          drawing="review"
          title="All reviewed"
          text="New icon suggestions show up here when you create or rename a category."
        />
      )}
      <Dialog open={changing !== null} onOpenChange={(o) => !o && setChanging(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change icon</DialogTitle>
            <DialogDescription className="sr-only">
              Search or browse the icons, pick one, then press Use this icon.
            </DialogDescription>
          </DialogHeader>
          <IconPicker value={picked} onChange={setPicked} recent={recentIcons} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setChanging(null)}>
              Cancel
            </Button>
            <Button
              disabled={!picked}
              onClick={() => {
                if (changing)
                  decide(changing, picked, picked === changing.icon ? "approved" : "rejected");
                setChanging(null);
              }}
            >
              Use this icon
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function without(all: Record<string, Done>, id: string): Record<string, Done> {
  const next = { ...all };
  delete next[id];
  return next;
}
