import { redirect } from "next/navigation";
import type { PageParams } from "@/app/library/library-page";
import { filteredLibrary } from "@/app/library/filtered-library";

/**
 * Archive is the Library with the Archived filter on, not a screen of its
 * own (spec 1b, 4.5). Old links and bookmarks to /archive land there.
 */
export default async function Archive({ searchParams }: { searchParams: Promise<PageParams> }) {
  redirect(filteredLibrary(await searchParams, "archived"));
}
