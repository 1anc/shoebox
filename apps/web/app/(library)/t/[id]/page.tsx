import { LibraryPage } from "@/app/library/library-page";

/** Everything with one tag (spec 4.3: tapping a tag shows everything with it). */
export default async function TagPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ id }, { q = "" }] = await Promise.all([params, searchParams]);
  return <LibraryPage place={{ kind: "tag", id }} query={q} />;
}
