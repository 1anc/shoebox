import { Tag } from "@shoebox/ui/shoebox/tag";
import { SiteMark } from "./bookmark-row";
import { CategoryEditor } from "./category-editor";
import { NeedsDetails } from "./needs-details";
import { SaveHistory } from "./save-history";
import { timeAgo } from "./time-ago";
import type { LibraryBookmark, LibraryCategory } from "./types";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-space-2">
      <h3 className="type-section text-ink-3">{title}</h3>
      {children}
    </section>
  );
}

/**
 * The Details tab (spec 6.1): title, one meta line, categories, tags, the
 * note, the "needs details" banner (spec 2.3) and the Save history (#16).
 * Categories can be changed here (#10). Other editing and other banners come
 * with their Issues (#11).
 */
export function DetailsTab({
  bookmark: b,
  categories,
}: {
  bookmark: LibraryBookmark;
  categories: LibraryCategory[];
}) {
  const note = b.type === "note" ? b.note?.split("\n").slice(1).join("\n").trim() : b.note;
  return (
    <div className="flex flex-col gap-space-6 px-gutter py-space-4">
      <div className="flex flex-col gap-space-2">
        <h2 className="type-heading">{b.title}</h2>
        <div className="type-meta flex flex-wrap items-center gap-space-2 text-ink-3">
          {b.site ? (
            <span className="inline-flex items-center gap-1 text-ink-2">
              <SiteMark bookmark={b} />
              {b.site}
            </span>
          ) : (
            <span className="text-ink-2">Text note</span>
          )}
          <span suppressHydrationWarning>Saved {timeAgo(b.savedAt)}</span>
        </div>
        {b.description ? (
          <p data-testid="details-description" className="type-small text-ink-2">
            {b.description}
          </p>
        ) : null}
      </div>
      {b.needsDetails ? <NeedsDetails bookmark={b} /> : null}
      <Section title="Categories">
        <CategoryEditor bookmark={b} categories={categories} />
      </Section>
      {b.tags.length ? (
        <Section title="Tags">
          <div className="flex flex-wrap gap-space-2">
            {b.tags.map((t) => (
              <Tag key={t.name} name={t.name} ai={t.ai} />
            ))}
          </div>
        </Section>
      ) : null}
      {note ? (
        <Section title="Note">
          <p className="type-body whitespace-pre-line">{note}</p>
        </Section>
      ) : null}
      <Section title="Save history">
        <SaveHistory bookmark={b} />
      </Section>
    </div>
  );
}
