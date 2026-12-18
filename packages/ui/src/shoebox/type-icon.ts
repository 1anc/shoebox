import {
  File,
  FileText,
  Image,
  Link,
  MessageSquare,
  StickyNote,
  Video,
  type LucideIcon,
} from "lucide-react";

/** What a bookmark is. Decides its icon when it has no cover picture. */
export type BookmarkType = "reddit" | "article" | "video" | "image" | "pdf" | "note" | "link";

/**
 * The one map from content type to icon (design-decisions.md: a bookmark with
 * no cover shows its content-type icon, not its category icon).
 */
export const typeIcon: Record<BookmarkType, LucideIcon> = {
  reddit: MessageSquare,
  article: FileText,
  video: Video,
  image: Image,
  pdf: File,
  note: StickyNote,
  link: Link,
};
