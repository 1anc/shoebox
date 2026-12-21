import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { openWholeThread, redditSaysRateLimited } from "../src/enrich/reddit-open";

const post = readFileSync(
  new URL("../../../tests/fixtures/reddit/post.html", import.meta.url),
  "utf8",
);

/** The fixture post with hidden-reply loaders that load (vanish) when clicked. */
function pageWithLoaders(count: number, failFirstOnce = false) {
  const loaders = Array.from(
    { length: count },
    (_, i) =>
      `<faceplate-partial loading="action" src="/svc/shreddit/more-comments/m${i}"><button>${i + 1} more replies</button></faceplate-partial>`,
  ).join("");
  const { document } = parseHTML(
    post.replace("</shreddit-comment-tree>", `${loaders}</shreddit-comment-tree>`),
  );
  const clicks: number[] = [];
  document.querySelectorAll("faceplate-partial button").forEach((button, i) => {
    let tries = 0;
    button.addEventListener("click", () => {
      clicks.push(i);
      tries += 1;
      if (!(failFirstOnce && i === 0 && tries === 1)) button.closest("faceplate-partial")!.remove();
    });
  });
  return { document: document as unknown as Document, clicks };
}

const quick = { cap: 1000, timeLimitMs: 5000, roundMs: 5 };

describe("Opening a Reddit post's hidden replies (spec 3, capture routes 1 and 2)", () => {
  it("opens every loader, two in the first round, and retries a failed one once", async () => {
    const { document, clicks } = pageWithLoaders(5, true);
    const rounds: number[] = [];
    await openWholeThread(document, { ...quick, onRound: (p) => rounds.push(p.loaded) });
    expect(clicks.slice(0, 2)).toEqual([0, 1]);
    // 5 loaders, and the first one twice.
    expect(clicks).toHaveLength(6);
    expect(document.querySelectorAll("faceplate-partial")).toHaveLength(0);
    expect(rounds.length).toBeGreaterThan(1);
  });

  it("stops at once when Reddit says it's rate limited", async () => {
    const { document, clicks } = pageWithLoaders(4);
    document.body.insertAdjacentHTML(
      "beforeend",
      "<p>Your request has been rate limited, please take a break for 98 seconds.</p>",
    );
    await openWholeThread(document, quick);
    expect(clicks).toHaveLength(0);
  });

  it("ignores the wording inside scripts and comments", () => {
    const { document } = parseHTML(
      `<body><script>var m="Your request has been rate limited"</script>
       <shreddit-comment><p>lol "your request has been rate limited"</p></shreddit-comment></body>`,
    );
    expect(redditSaysRateLimited(document as unknown as Document)).toBe(false);
  });
});
