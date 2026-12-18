"use client";

import { ArrowUpDown, Check } from "lucide-react";
import { bestMatch, sorts, type Sort } from "@shoebox/core/search/filters";
import { Button } from "@shoebox/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import { Icon } from "@shoebox/ui/icon";

/**
 * The sort button next to the bookmark count (spec 5.3). Choosing Random
 * again shuffles again. While searching, "Best match" comes first and is
 * where a new search starts.
 */
export function SortMenu({
  sort,
  onSort,
  searching = false,
}: {
  sort: Sort;
  onSort: (sort: Sort) => void;
  searching?: boolean;
}) {
  const options = searching ? [bestMatch, ...sorts] : sorts;
  const label = options.find((s) => s.value === sort)?.label ?? "Newest";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Sort: ${label}`}>
          <ArrowUpDown />
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Sort</DropdownMenuLabel>
        {options.map((s) => (
          <DropdownMenuItem
            key={s.value}
            role="menuitemradio"
            aria-checked={s.value === sort}
            onSelect={() => onSort(s.value)}
          >
            <span className="flex-1">
              {s.value === "random" && sort === "random" ? "Shuffle again" : s.label}
            </span>
            {s.value === sort ? <Icon icon={Check} /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
