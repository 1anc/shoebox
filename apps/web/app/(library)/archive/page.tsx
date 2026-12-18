import { LibraryPage, type PageParams } from "@/app/library/library-page";

/** Archive (spec 1b Quick filters, 4.5): archived bookmarks, newest first, and searchable. */
export default async function Archive({ searchParams }: { searchParams: Promise<PageParams> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  return <LibraryPage place={{ kind: "archive" }} query={q} params={params} />;
}
