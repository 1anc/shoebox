import type { LucideIcon } from "lucide-react";
import { iconByName } from "@shoebox/ui/shoebox/icon-search";

/**
 * Turns a stored icon name ("croissant") into its Lucide icon, from the icon
 * picker's catalogue (spec 4.2). The folder when none is set or it's unknown.
 */
export function categoryIcon(name: string | undefined): LucideIcon {
  return iconByName(name);
}

/** The icon props for a stored icon name. */
export function categoryGlyph(stored: string): { icon: LucideIcon } {
  return { icon: iconByName(stored) };
}
