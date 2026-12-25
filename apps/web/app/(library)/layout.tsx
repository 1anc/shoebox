import type { ReactNode } from "react";
import { serverNow } from "@/lib/changes/server-now";
import { signedInAs } from "@/lib/supabase/server";
import { Frame } from "../library/frame";
import { loadCategories, loadTags } from "../library/load";
import { loadReviewCount } from "../review/load";
import { countTrash } from "../library/trash-load";

/**
 * The Library, the Inbox and every category share this frame. Next.js keeps
 * it on screen between them, so its data (the sidebar's categories and
 * counts) loads once, and again only after a change.
 */
export default async function LibraryLayout({ children }: { children: ReactNode }) {
  const loadedAt = serverNow();
  const [{ categories, counts }, trash, reviewCount, tags, account] = await Promise.all([
    loadCategories(),
    countTrash(),
    loadReviewCount(),
    loadTags(),
    signedInAs(),
  ]);
  return (
    <Frame
      categories={categories}
      tags={tags}
      counts={{ ...counts, trash }}
      reviewCount={reviewCount}
      account={account}
      loadedAt={loadedAt}
    >
      {children}
    </Frame>
  );
}
