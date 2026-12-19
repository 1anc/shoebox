import type { ReactNode } from "react";
import { Frame } from "../library/frame";
import { loadCategories } from "../library/load";
import { loadReviewCount } from "../review/load";
import { countTrash } from "../library/trash-load";

/**
 * The Library, the Inbox and every category share this frame. Next.js keeps
 * it on screen between them, so its data (the sidebar's categories and
 * counts) loads once, and again only after a change.
 */
export default async function LibraryLayout({ children }: { children: ReactNode }) {
  const [{ categories, counts }, trash, reviewCount] = await Promise.all([
    loadCategories(),
    countTrash(),
    loadReviewCount(),
  ]);
  return (
    <Frame categories={categories} counts={{ ...counts, trash }} reviewCount={reviewCount}>
      {children}
    </Frame>
  );
}
