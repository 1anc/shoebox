/**
 * Reddit details on the server (spec 3, capture route 3: "the server tries
 * once"). Reddit blocks or limits servers (Phase 0), and answers them with a
 * general page titled just "Reddit" (bug #72). So the server asks Reddit's
 * oEmbed address once, and otherwise builds a title from the link itself:
 * post links carry the post's title words, and subreddit links their name.
 * The full post and comments come later from the phone or Vivaldi (Phase 2).
 */
import { decodeText, extractDetails, type PageDetails } from "./details";
import { fetchPage, type FetchedPage } from "./fetch-page";

export type RedditLink =
  | { kind: "post"; subreddit: string | null; postId: string; slug: string | null }
  | { kind: "subreddit"; subreddit: string }
  | { kind: "user"; user: string }
  /** The Reddit app's share links (`/r/x/s/abc`, `redd.it/abc`): they redirect to the post. */
  | { kind: "share" }
  | { kind: "other" };

export function isRedditHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  return host === "reddit.com" || host.endsWith(".reddit.com") || host === "redd.it";
}

/** What a Reddit link points at, read from its address alone. Null for other sites. */
export function readRedditLink(link: string): RedditLink | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (!isRedditHost(url.hostname)) return null;
  const parts = url.pathname
    .split("/")
    .filter(Boolean)
    .map((p) => decodeURIComponent(p));
  if (url.hostname.toLowerCase().replace(/^www\./, "") === "redd.it") return { kind: "share" };

  const [first, second, third, fourth, fifth] = parts;
  const lower = first?.toLowerCase();
  if (lower === "comments" && second) {
    return { kind: "post", subreddit: null, postId: second, slug: third ?? null };
  }
  if ((lower === "u" || lower === "user") && second) {
    // A post on someone's profile: /user/name/comments/id/slug
    if (third?.toLowerCase() === "comments" && fourth) {
      return { kind: "post", subreddit: `u/${second}`, postId: fourth, slug: fifth ?? null };
    }
    return { kind: "user", user: second };
  }
  if (lower === "r" && second) {
    const sub = `r/${second}`;
    if (third?.toLowerCase() === "s" && fourth) return { kind: "share" };
    if (third?.toLowerCase() === "comments" && fourth) {
      return { kind: "post", subreddit: sub, postId: fourth, slug: fifth ?? null };
    }
    return { kind: "subreddit", subreddit: sub };
  }
  return { kind: "other" };
}

/**
 * Titles Reddit gives every page when it won't show a server the real one,
 * such as "Reddit", "Reddit - Dive into anything" or a block page. They say
 * nothing about the bookmark, so they are treated as no title.
 */
export function isGeneralRedditTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  return (
    t === "" ||
    t === "reddit" ||
    t === "reddit.com" ||
    t.startsWith("reddit - ") ||
    t.startsWith("reddit — ") ||
    t === "blocked" ||
    t.startsWith("you've been blocked") ||
    t === "too many requests" ||
    t === "whoa there, pardner!"
  );
}

/** "how_do_you_keep_a_starter" → "How do you keep a starter". */
function titleFromSlug(slug: string): string {
  const words = slug.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : "";
}

/**
 * The best details the address alone gives: the post's title words, the
 * subreddit or the user. The site name is the subreddit, so the list says
 * where the post is. Null when the address says nothing useful.
 */
export function redditDetailsFromAddress(link: string): PageDetails | null {
  const reddit = readRedditLink(link);
  if (!reddit) return null;
  const base = { description: "", type: "reddit" as const };
  switch (reddit.kind) {
    case "post": {
      const title = reddit.slug ? titleFromSlug(reddit.slug) : "";
      if (!title) return null;
      return { ...base, title, siteName: reddit.subreddit ?? "Reddit" };
    }
    case "subreddit":
      return { ...base, title: reddit.subreddit, siteName: "Reddit" };
    case "user":
      return { ...base, title: `u/${reddit.user}`, siteName: "Reddit" };
    default:
      return null;
  }
}

/** Reddit's oEmbed address for a post or comment link. Null for anything else. */
export function redditOembedAddress(link: string): string | null {
  const reddit = readRedditLink(link);
  if (reddit?.kind !== "post") return null;
  return `https://www.reddit.com/oembed?url=${encodeURIComponent(link)}`;
}

/** Reads Reddit's oEmbed answer. Null when it has no real title. */
export function redditDetailsFromOembed(json: string, link: string): PageDetails | null {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  const title = typeof data.title === "string" ? decodeText(data.title) : "";
  if (isGeneralRedditTitle(title)) return null;
  const reddit = readRedditLink(link);
  const subreddit = reddit?.kind === "post" ? reddit.subreddit : null;
  return { title, description: "", siteName: subreddit ?? "Reddit", type: "reddit" };
}

type Fetch = (link: string) => Promise<FetchedPage>;

/**
 * The server's one try at a Reddit link (spec 3, route 3), in this order:
 * 1. A share link is followed to the post it points at.
 * 2. A post: Reddit's oEmbed answer.
 * 3. The page itself, if Reddit shows the server more than a general page.
 * 4. Otherwise the details are made from the address. That is complete for
 *    a subreddit or a user ("r/Sourdough"), but not for a post, whose text
 *    and exact title are still missing (`complete` false).
 * It never throws: a failed request just moves on to the next step.
 */
export async function redditDetails(
  link: string,
  fetcher: Fetch = fetchPage,
): Promise<{ details: PageDetails | null; complete: boolean; finalUrl: string }> {
  let url = link;
  const tryFetch = async (address: string) => {
    try {
      const page = await fetcher(address);
      // Logs keep links and outcomes, never page content (architecture pattern 12).
      console.log(`Reddit details: ${page.status} from ${new URL(address).pathname.slice(0, 80)}`);
      return page.status < 400 ? page : null;
    } catch (err) {
      console.log(`Reddit details: failed (${err instanceof Error ? err.message : String(err)})`);
      return null;
    }
  };

  let page: FetchedPage | null = null;
  if (readRedditLink(url)?.kind === "share") {
    page = await tryFetch(url);
    if (page) url = page.finalUrl;
  }

  const oembed = redditOembedAddress(url);
  if (oembed) {
    const answer = await tryFetch(oembed);
    const details = answer ? redditDetailsFromOembed(answer.html, url) : null;
    if (details) return { details, complete: true, finalUrl: url };
  }

  if (!page) page = await tryFetch(url);
  if (page?.html) {
    const found = extractDetails(page.html, page.finalUrl, page.contentType);
    if (!isGeneralRedditTitle(found.title)) {
      const fromAddress = redditDetailsFromAddress(page.finalUrl);
      return {
        details: { ...found, siteName: fromAddress?.siteName ?? "Reddit", type: "reddit" },
        complete: true,
        finalUrl: page.finalUrl,
      };
    }
  }

  const kind = readRedditLink(url)?.kind;
  return {
    details: redditDetailsFromAddress(url),
    complete: kind === "subreddit" || kind === "user",
    finalUrl: url,
  };
}
