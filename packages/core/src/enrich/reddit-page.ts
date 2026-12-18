/**
 * Reads a Reddit post and its comments from Reddit's own page (spec 3,
 * capture routes 1 and 2). It runs where the page is open: the Vivaldi
 * extension reads the tab, and the phone reads its hidden browser page. So it
 * uses only the browser's DOM, never Node. Built on the Phase 0 parser
 * (phase0/android-test/www/reddit-parse.js), which worked on 10 of 11 real
 * posts on the phone.
 *
 * Reddit's page ("shreddit") keeps the details in attributes:
 * <shreddit-post post-title subreddit-prefixed-name author post-type …> and
 * <shreddit-comment thingid parentid author score depth …>.
 */

export type RedditPostType = "text" | "image" | "gallery" | "video" | "link";

export type RedditComment = {
  /** Reddit's id without the "t1_" part. */
  id: string;
  /** The comment it answers; null for a top-level comment. */
  parent: string | null;
  depth: number;
  author: string | null;
  body: string;
  score: number | null;
  postedAt: string | null;
  edited: boolean;
  /** Deleted on Reddit after an earlier capture had its text (spec 3, re-capture). */
  removedUpstream?: boolean;
};

export type MentionedLink = {
  url: string;
  /** The comment it was found in; null when it was in the post. */
  commentId: string | null;
  text: string | null;
};

export type RedditCapture = {
  post: {
    redditId: string;
    title: string;
    subreddit: string | null;
    author: string | null;
    body: string;
    postType: RedditPostType;
    linkedUrl: string | null;
    score: number | null;
    commentCount: number | null;
    flair: string | null;
    nsfw: boolean;
    postedAt: string | null;
    /** Picture addresses in the post, for the image download (spec 3). */
    images: string[];
  };
  comments: RedditComment[];
  links: MentionedLink[];
};

const POST_BODY = '[slot="text-body"], shreddit-post-text-body, [id$="-post-rtjson-content"]';
const COMMENT_BODY = '[slot="comment"], [id$="-comment-rtjson-content"]';

const stripPrefix = (id: string | null) => (id ? id.replace(/^t[13]_/, "") : null);

const textOf = (el: Element | null) =>
  el
    ? (el.textContent ?? "")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "";

const number = (value: string | null) => {
  const n = value === null ? NaN : Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
};

const isoTime = (value: string | null) => {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

/** querySelectorAll that also looks inside <template>s, where Reddit keeps parts of the page. */
function all(root: ParentNode, selector: string): Element[] {
  const found = [...root.querySelectorAll(selector)];
  for (const template of root.querySelectorAll("template")) {
    const content = (template as HTMLTemplateElement).content;
    if (content) found.push(...all(content, selector));
  }
  return found;
}

/** The first match inside a comment, but not inside one of its replies. */
function own(comment: Element, selector: string): Element | null {
  return (
    [...comment.querySelectorAll(selector)].find(
      (el) => el.closest("shreddit-comment") === comment,
    ) ?? null
  );
}

const URL_RE = /https?:\/\/[^\s<>"'\])}]+/g;
const cleanUrl = (u: string) => u.replace(/&amp;/g, "&").replace(/[.,;:!?*]+$/, "");

/** Links worth listing: not Reddit's own home, user and subreddit pages. */
export function isMentionable(url: string): boolean {
  return (
    !/^https?:\/\/([a-z]+\.)?reddit\.com\/(u|user)\//i.test(url) &&
    !/^https?:\/\/([a-z]+\.)?reddit\.com\/r\/[^/]+\/?$/i.test(url) &&
    !/^https?:\/\/([a-z]+\.)?reddit\.com\/?$/i.test(url)
  );
}

/** Every link in a piece of the page: its <a href>s, then addresses typed as text. */
function linksIn(el: Element | null): { url: string; text: string | null }[] {
  if (!el) return [];
  const found = new Map<string, string | null>();
  for (const a of el.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (!/^https?:/i.test(href)) continue;
    const url = cleanUrl(href);
    const label = textOf(a);
    if (!found.has(url)) found.set(url, label && label !== url ? label : null);
  }
  for (const m of (el.textContent ?? "").matchAll(URL_RE)) {
    const url = cleanUrl(m[0]);
    if (!found.has(url)) found.set(url, null);
  }
  return [...found].map(([url, text]) => ({ url, text }));
}

function postType(value: string | null): RedditPostType {
  const type = (value ?? "").toLowerCase();
  if (type === "self" || type === "text") return "text";
  if (type === "multi_media" || type === "gallery") return "gallery";
  if (type === "image" || type === "video" || type === "link") return type;
  return "text";
}

/** Deleted on Reddit: its author and text are replaced. */
export const isRemovedText = (body: string) => /^\[(removed|deleted)\]$/i.test(body.trim());

/** The post and its comments, or null when the page shows no post. */
export function readRedditPage(root: ParentNode): RedditCapture | null {
  const p = all(root, "shreddit-post")[0];
  if (!p) return null;
  const redditId = stripPrefix(p.getAttribute("id")) ?? stripPrefix(p.getAttribute("thingid"));
  if (!redditId) return null;

  const bodyEl = all(root, POST_BODY)[0] ?? null;
  const type = postType(p.getAttribute("post-type"));
  const contentHref = p.getAttribute("content-href");
  const images = [
    ...new Set(
      [...p.querySelectorAll("img[src]")]
        .map((img) => img.getAttribute("src") ?? "")
        .filter((src) => /^https:\/\/(i|preview)\.redd\.it\//.test(src)),
    ),
  ];

  const links = new Map<string, MentionedLink>();
  const addLinks = (found: { url: string; text: string | null }[], commentId: string | null) => {
    for (const { url, text } of found) {
      if (isMentionable(url) && !links.has(url)) links.set(url, { url, commentId, text });
    }
  };
  addLinks(linksIn(bodyEl), null);
  if (type === "link" && contentHref && /^https?:/i.test(contentHref)) {
    addLinks([{ url: contentHref, text: null }], null);
  }

  const comments = new Map<string, RedditComment>();
  for (const el of all(root, "shreddit-comment")) {
    const id = stripPrefix(el.getAttribute("thingid"));
    if (!id || comments.has(id)) continue;
    const parentId = el.getAttribute("parentid");
    const body = own(el, COMMENT_BODY);
    const time = own(el, "faceplate-timeago[ts], time[datetime]");
    comments.set(id, {
      id,
      parent: parentId?.startsWith("t1_") ? stripPrefix(parentId) : null,
      depth: number(el.getAttribute("depth")) ?? 0,
      author: el.getAttribute("author"),
      body: textOf(body),
      score: number(el.getAttribute("score")),
      postedAt: isoTime(time?.getAttribute("ts") ?? time?.getAttribute("datetime") ?? null),
      edited: !!own(el, '[slot="edited"], faceplate-timeago[edited]'),
    });
    addLinks(linksIn(body), id);
  }

  const subreddit = p.getAttribute("subreddit-prefixed-name");
  return {
    post: {
      redditId,
      title: p.getAttribute("post-title") ?? "",
      subreddit: subreddit ? `r/${subreddit.replace(/^r\//, "")}` : null,
      author: p.getAttribute("author"),
      body: textOf(bodyEl),
      postType: type,
      linkedUrl: type === "link" ? contentHref : null,
      score: number(p.getAttribute("score")),
      commentCount: number(p.getAttribute("comment-count")),
      flair: textOf(all(root, "shreddit-post-flair")[0] ?? null) || null,
      nsfw: p.hasAttribute("nsfw"),
      postedAt: isoTime(p.getAttribute("created-timestamp")),
      images,
    },
    comments: [...comments.values()],
    links: [...links.values()],
  };
}
