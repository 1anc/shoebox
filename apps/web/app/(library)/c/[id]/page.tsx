import { LibraryPage, type PageParams } from "@/app/library/library-page";

/** One category, with its subcategories' bookmarks (spec 4.1). */
export default async function Category({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<PageParams>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const q = typeof query.q === "string" ? query.q : "";
  return <LibraryPage place={{ kind: "category", id }} query={q} params={query} />;
}
