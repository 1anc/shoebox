"use client";

import { Ellipsis, Trash2 } from "lucide-react";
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
 * For now it holds Trash, with how many items are in it. Select many and
 * Settings join it with their features.
 */
export function LibraryMoreButton() {
  const { go, trashCount } = useFrame();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="More for the Library">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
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
