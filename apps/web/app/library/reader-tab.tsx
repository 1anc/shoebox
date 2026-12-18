"use client";

import { AArrowUp, Archive, BookOpenText } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  readingMinutes,
  type ReaderBlock,
  type ReaderDoc,
  type ReaderInline,
} from "@shoebox/core/enrich/reader-doc";
import { Button } from "@shoebox/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@shoebox/ui/components/popover";
import { Skeleton } from "@shoebox/ui/components/skeleton";
import { EmptyState } from "@shoebox/ui/empty-state";
import { SegmentedControl } from "@shoebox/ui/shoebox/segmented-control";
import { loadReader } from "./reader-actions";
import { useReaderSize, type ReaderSize } from "./use-reader-size";
import type { LibraryBookmark } from "./types";

const SIZE_CLASS: Record<ReaderSize, string> = {
  s: "type-reader-s",
  m: "type-reader",
  l: "type-reader-l",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

type State =
  | { kind: "loading" }
  | { kind: "ready"; doc: ReaderDoc; readAt: string }
  | { kind: "pending" }
  | { kind: "missing" }
  | { kind: "error"; message: string };

/** While the page is still being read, look again this often, for this long. */
const POLL_MS = 3_000;
const POLL_FOR_MS = 90_000;

/**
 * The Reader tab (spec 6.1): the saved page as clean text and pictures in
 * the app's own style, with a text-size (Aa) button. The text comes from a
 * Reader document (`@shoebox/core/enrich/reader-doc`), drawn block by block,
 * so nothing from the page is put on screen as HTML (architecture pattern 11).
 * Reddit posts get their own Reader with Reddit capture (spec 3, Phase 2).
 */
export function ReaderTab({ bookmark: b }: { bookmark: LibraryBookmark }) {
  const isReddit = b.type === "reddit";
  const [state, setState] = useState<State>(isReddit ? { kind: "missing" } : { kind: "loading" });
  const [size, setSize] = useReaderSize();

  useEffect(() => {
    if (isReddit) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const look = () =>
      loadReader(b.id).then(
        (r) => {
          if (!live) return;
          if (!r.ok) return setState({ kind: "error", message: r.error });
          if (r.doc) return setState({ kind: "ready", doc: r.doc, readAt: r.readAt });
          if (r.pending && Date.now() - started < POLL_FOR_MS) {
            setState({ kind: "pending" });
            timer = setTimeout(look, POLL_MS);
          } else setState({ kind: "missing" });
        },
        () => live && setState({ kind: "error", message: "Couldn't load the Reader text." }),
      );
    void look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [b.id, isReddit]);

  if (state.kind === "loading") {
    return (
      <div
        aria-busy="true"
        aria-label="Loading Reader"
        className="flex flex-col gap-space-3 px-gutter py-space-4"
      >
        <Skeleton className="h-space-4 w-1/3" />
        <Skeleton className="h-space-8 w-3/4" />
        <Skeleton className="h-space-16 w-full" />
        <Skeleton className="h-space-16 w-full" />
      </div>
    );
  }
  if (state.kind !== "ready") {
    const [title, text] =
      state.kind === "error"
        ? ["Reader didn't load", state.message]
        : state.kind === "pending"
          ? ["Getting the Reader text", "It's read in the background and shows here in a moment."]
          : isReddit
            ? [
                "Reader for Reddit comes later",
                "The post and its comments arrive here with Reddit capture.",
              ]
            : [
                "No Reader text for this page",
                "Shoebox couldn't find an article on this page. The Page tab shows the live site.",
              ];
    return <EmptyState icon={BookOpenText} title={title} text={text} />;
  }

  const { doc, readAt } = state;
  const meta = [
    b.site,
    doc.byline,
    doc.publishedAt ? dateFormat.format(new Date(doc.publishedAt)) : undefined,
    doc.wordCount ? `${readingMinutes(doc.wordCount)} min read` : undefined,
  ].filter(Boolean);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-space-2 border-b px-gutter py-space-1 text-ink-3">
        <Archive className="size-icon-sm" aria-hidden />
        <span className="type-meta" suppressHydrationWarning>
          From the page as read on {dateFormat.format(new Date(readAt))}
        </span>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Text size" className="ml-auto">
              <AArrowUp />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-fit p-space-2">
            <SegmentedControl
              label="Text size"
              value={size}
              onValueChange={setSize}
              options={[
                { value: "s", label: "Small" },
                { value: "m", label: "Medium" },
                { value: "l", label: "Large" },
              ]}
            />
          </PopoverContent>
        </Popover>
      </div>
      <article
        className={`mx-auto flex w-full max-w-reader min-w-0 flex-col gap-space-4 overflow-y-auto px-gutter py-space-6 ${SIZE_CLASS[size]}`}
      >
        <header className="flex flex-col gap-space-2">
          <div className="type-meta flex flex-wrap gap-x-space-2 text-ink-3">
            {meta.map((m, i) => (
              <span key={i}>
                {i ? <span aria-hidden="true">· </span> : null}
                {m}
              </span>
            ))}
          </div>
          {/* The bookmark's title, which the owner may have changed, wins. */}
          <h1 className="type-page">{b.title || doc.title}</h1>
        </header>
        {doc.blocks.map((block, i) => (
          <Block key={i} block={block} />
        ))}
      </article>
    </div>
  );
}

function Inlines({ content }: { content: ReaderInline[] }) {
  return content.map((r, i) => {
    let node: ReactNode = r.text;
    if (r.code) node = <code className="rounded-xs bg-surface-2 px-1 font-mono">{node}</code>;
    if (r.italic) node = <em>{node}</em>;
    if (r.bold) node = <strong className="font-semibold">{node}</strong>;
    if (r.href) {
      node = (
        <a
          href={r.href}
          target="_blank"
          rel="noreferrer nofollow"
          className="text-primary underline underline-offset-2"
        >
          {node}
        </a>
      );
    }
    return <span key={i}>{node}</span>;
  });
}

const HEADING_CLASS = {
  2: "type-heading mt-space-2",
  3: "type-title mt-space-2",
  4: "type-section",
};

function Block({ block }: { block: ReaderBlock }) {
  switch (block.kind) {
    case "paragraph":
      return (
        <p>
          <Inlines content={block.content} />
        </p>
      );
    case "heading": {
      const H = `h${block.level}` as "h2" | "h3" | "h4";
      return (
        <H className={HEADING_CLASS[block.level]}>
          <Inlines content={block.content} />
        </H>
      );
    }
    case "list": {
      const L = block.ordered ? "ol" : "ul";
      return (
        <L
          className={`flex flex-col gap-space-1 pl-space-6 ${block.ordered ? "list-decimal" : "list-disc"}`}
        >
          {block.items.map((item, i) => (
            <li key={i}>
              <Inlines content={item} />
            </li>
          ))}
        </L>
      );
    }
    case "quote":
      return (
        <blockquote className="border-l-2 border-line-strong pl-space-4 text-ink-2 italic">
          <Inlines content={block.content} />
        </blockquote>
      );
    case "code":
      return (
        <pre className="type-small overflow-x-auto rounded-sm bg-surface-2 p-space-3 font-mono">
          <code>{block.text}</code>
        </pre>
      );
    case "image":
      return (
        <figure className="flex flex-col gap-space-1">
          {/* Pictures still load from the site for now; copies in our own
              storage come with media_files (spec 3, 8.3). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={block.src}
            alt={block.alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-auto max-w-full rounded-xs"
          />
          {block.caption ? (
            <figcaption className="type-meta text-ink-3">{block.caption}</figcaption>
          ) : null}
        </figure>
      );
    case "rule":
      return <hr className="my-space-2 border-line" />;
  }
}
