"use client";

import { useState } from "react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";
import { ICON_GROUPS, ICONS, type CatalogIcon } from "./icon-catalog";
import { findIcons, iconNamed } from "./icon-search";
import { SearchField } from "./search-field";

function Grid({
  icons,
  value,
  onChange,
  label,
}: {
  icons: CatalogIcon[];
  value: string;
  onChange: (name: string) => void;
  label: string;
}) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-[repeat(auto-fill,minmax(var(--control),1fr))] gap-space-1"
    >
      {icons.map((i) => (
        <li key={i.name}>
          <button
            type="button"
            title={i.name.replaceAll("-", " ")}
            aria-label={i.name.replaceAll("-", " ")}
            aria-pressed={i.name === value}
            onClick={() => onChange(i.name)}
            className={cn(
              "grid size-control place-items-center rounded-md text-ink-2 hover:bg-surface-sunken focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              "aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary",
            )}
          >
            <Icon icon={i.icon} size="lg" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * The category icon picker (spec 4.2): Lucide icons only (the owner, 2026-12-15),
 * with instant search by name and tag, a Recent row, and every icon browsable
 * by group. Picking only selects; the dialog around it saves.
 */
export function IconPicker({
  value,
  onChange,
  recent = [],
}: {
  value: string;
  onChange: (name: string) => void;
  /** Icon names used lately, newest first. */
  recent?: string[];
}) {
  const [query, setQuery] = useState("");
  const found = findIcons(query);
  const recentIcons = recent.flatMap((n) => iconNamed(n) ?? []);

  return (
    <div className="flex min-h-0 flex-col gap-space-3">
      <SearchField
        autoFocus
        value={query}
        onValueChange={setQuery}
        label="Search icons"
        placeholder="Search icons, such as bread or travel"
      />
      <div className="-mx-space-1 max-h-80 overflow-y-auto px-space-1">
        {query.trim() ? (
          found.length ? (
            <Grid icons={found} value={value} onChange={onChange} label="Found icons" />
          ) : (
            <p className="type-small text-ink-3">No icon matches. Try a simpler word.</p>
          )
        ) : (
          <div className="flex flex-col gap-space-4">
            {recentIcons.length ? (
              <section className="flex flex-col gap-space-2">
                <h3 className="type-section text-ink-3">Recent</h3>
                <Grid icons={recentIcons} value={value} onChange={onChange} label="Recent icons" />
              </section>
            ) : null}
            {ICON_GROUPS.map((group, g) => (
              <section key={group} className="flex flex-col gap-space-2">
                <h3 className="type-section text-ink-3">{group}</h3>
                <Grid
                  icons={ICONS.filter((i) => i.group === g)}
                  value={value}
                  onChange={onChange}
                  label={group}
                />
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
