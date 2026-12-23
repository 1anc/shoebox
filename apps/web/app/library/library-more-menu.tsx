"use client";

import { Ellipsis, ListChecks, Trash2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@shoebox/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import { useFrame } from "./frame";

/**
 * The ⋯ menu in the Library's top bar, on the phone and on desktop (spec 1b).
 * It holds Select many and Trash, with how many items are in it. Settings
 * joins it with its feature.
 */
export function LibraryMoreButton({ onSelectMany }: { onSelectMany?: () => void }) {
  const { go, trashCount } = useFrame();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="More for the Library">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onSelectMany ? (
          <DropdownMenuItem className="lg:hidden" onSelect={onSelectMany}>
            <ListChecks />
            Select many
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/trash" onClick={() => go("trash")}>
            <Trash2 />
            Trash
            <DropdownMenuShortcut className="numbers-tabular">{trashCount}</DropdownMenuShortcut>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
