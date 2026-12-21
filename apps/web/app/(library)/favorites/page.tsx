import { redirect } from "next/navigation";
import type { PageParams } from "@/app/library/library-page";
import { filteredLibrary } from "@/app/library/filtered-library";

/**
 * Favorites is the Library with the Favorites filter on, not a screen of its
 * own (spec 1b, 4.5). Old links and bookmarks to /favorites land there.
 */
export default async function Favorites({ searchParams }: { searchParams: Promise<PageParams> }) {
  redirect(filteredLibrary(await searchParams, "favorite"));
}
