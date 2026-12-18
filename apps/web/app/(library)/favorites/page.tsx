import { LibraryPage, type PageParams } from "@/app/library/library-page";

/** Favorites (spec 1b Quick filters, 4.5): starred bookmarks, newest first. */
export default async function Favorites({ searchParams }: { searchParams: Promise<PageParams> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  return <LibraryPage place={{ kind: "favorites" }} query={q} params={params} />;
}
