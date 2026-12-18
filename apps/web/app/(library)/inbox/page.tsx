import { LibraryPage, type PageParams } from "@/app/library/library-page";

/** The Inbox (spec 2.4): bookmarks with no category yet. */
export default async function Inbox({ searchParams }: { searchParams: Promise<PageParams> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  return <LibraryPage place={{ kind: "inbox" }} query={q} params={params} />;
}
