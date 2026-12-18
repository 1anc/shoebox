import { LibraryPage, type PageParams } from "@/app/library/library-page";

/** The Library (spec 1b), or search results while ?q= is set. */
export default async function Home({ searchParams }: { searchParams: Promise<PageParams> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  return <LibraryPage place={{ kind: "library" }} query={q} params={params} />;
}
