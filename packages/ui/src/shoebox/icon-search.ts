import { Folder } from "lucide-react";
import { ICONS, type CatalogIcon } from "./icon-catalog";

const byName = new Map(ICONS.map((i) => [i.name, i]));

/** The catalogue entry for a stored icon name, if there is one. */
export function iconNamed(name: string): CatalogIcon | undefined {
  return byName.get(name);
}

/** The Lucide icon stored on a category ("croissant"), or the folder when none is set. */
export function iconByName(name: string | undefined | null) {
  return (name && byName.get(name)?.icon) || Folder;
}

/** Icons whose name or tags have a word starting with every typed word (spec 4.2). */
export function findIcons(query: string): CatalogIcon[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return ICONS.filter((i) => {
    const own = i.words.split(" ");
    return words.every((w) => own.some((o) => o.startsWith(w)));
  });
}
