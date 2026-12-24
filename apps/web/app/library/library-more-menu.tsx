"use client";

import { Ellipsis, SquareCheckBig, Trash2 } from "lucide-react";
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
import { useTrash } from "./trash-now";

/**
 * The ⋯ menu in the Library's top bar, on the phone and on desktop (spec 1b).
 * It holds Select many and Trash, with how many items are in it. Settings
 * joins it with its feature.
 */
export function LibraryMoreButton({ onSelectMany }: { onSelectMany?: () => void }) {
  const { go } = useFrame();
  const { count } = useTrash();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="More for the Library">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onSelectMany ? (
          <DropdownMenuItem onSelect={onSelectMany}>
            <SquareCheckBig />
            Select many
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/trash" onClick={() => go("trash")}>
            <Trash2 />
            Trash
            <DropdownMenuShortcut className="numbers-tabular">{count}</DropdownMenuShortcut>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
