// Phase 0 cloud tests, run by .github/workflows/phase0-cloud.yml.
//   node run.mjs snapshot <urls…>  RED-5: save a copy of each Reddit page, then reopen the copy.
//   node run.mjs frames <urls…>    Which sites can be shown in the Page tab (VIEW-1 input).
// Results go to out/results.json and out/summary.md.
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { frameVerdict, postTitleCheck } from "./frames.js";

const [mode, ...args] = process.argv.slice(2);
const urls = args
  .join(" ")
  .split(/[\s,]+/)
  .filter((u) => /^https?:\/\//.test(u));
await mkdir("out", { recursive: true });

const BLOCK_SIGNS =
  /blocked by network security|whoa there|you've been blocked|too many requests|prove you're human|verify you are human/i;

async function snapshot() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const context = await browser.newContext({
    locale: "en-GB",
    viewport: { width: 1280, height: 1600 },
  });
  const results = [];
  let n = 0;
  for (const url of urls) {
    n++;
    const variants = [
      ["www", url.replace(/\/\/(old\.|m\.|np\.)?reddit\.com/, "//www.reddit.com")],
      ["old", url.replace(/\/\/(www\.|m\.|np\.)?reddit\.com/, "//old.reddit.com")],
    ];
    for (const [kind, u] of variants) {
      const r = { n, kind, url: u };
      const page = await context.newPage();
      try {
        const resp = await page.goto(u, { waitUntil: "domcontentloaded", timeout: 45000 });
        r.status = resp ? resp.status() : null;
        await page.waitForTimeout(4000);
        for (let i = 0; i < 4; i++) {
          await page.mouse.wheel(0, 3000);
          await page.waitForTimeout(800);
        }
        r.finalUrl = page.url();
        const info = await page.evaluate(() => {
          const sp = document.querySelector("shreddit-post");
          const old = document.querySelector(".thing.link a.title");
          return {
            title: sp ? sp.getAttribute("post-title") : old ? old.textContent.trim() : "",
            comments: document.querySelectorAll("shreddit-comment, .thing.comment").length,
            commentCount: sp
              ? Number(sp.getAttribute("comment-count"))
              : Number(
                  (document.querySelector(".thing.link") || { dataset: {} }).dataset
                    .commentsCount || 0,
                ),
            text: document.body ? document.body.innerText.slice(0, 3000) : "",
          };
        });
        r.title = info.title;
        r.commentsShown = info.comments;
        r.commentsOnReddit = info.commentCount;
        r.blocked = !info.title && BLOCK_SIGNS.test(info.text);
        const cdp = await context.newCDPSession(page);
        const { data } = await cdp.send("Page.captureSnapshot", { format: "mhtml" });
        r.copyFile = `copy-${n}-${kind}.mhtml`;
        r.copyBytes = data.length;
        await writeFile(`out/${r.copyFile}`, data);
        await page.screenshot({ path: `out/shot-${n}-${kind}.jpg`, type: "jpeg", quality: 60 });
        // Reopen the saved copy offline and check that it shows the post.
        const copy = await context.newPage();
        await copy.route(/^https?:/, (route) => route.abort());
        await copy.goto("file://" + process.cwd() + "/out/" + r.copyFile, { timeout: 30000 });
        const copyText = await copy.evaluate(() => (document.body ? document.body.innerText : ""));
        r.copyShowsPost = postTitleCheck(copyText, info.title);
        r.copyComments = await copy.evaluate(
          () => document.querySelectorAll("shreddit-comment, .thing.comment").length,
        );
        await copy.close();
      } catch (e) {
        r.error = String(e.message || e).slice(0, 300);
      }
      await page.close();
      results.push(r);
      console.log(JSON.stringify(r));
    }
  }
  await browser.close();
  const lines = [
    "| # | Page | Status | Title found | Comments shown (of) | Copy opens and shows post | Comments in copy |",
    "|---|---|---|---|---|---|---|",
  ];
  for (const r of results) {
    lines.push(
      `| ${r.n} | ${r.kind} | ${r.error ? "error: " + r.error.slice(0, 60) : r.status}${r.blocked ? " (blocked)" : ""} | ${r.title ? "yes" : "no"} | ${r.commentsShown ?? "-"} (${r.commentsOnReddit ?? "-"}) | ${r.copyShowsPost ? "yes" : "no"} | ${r.copyComments ?? "-"} |`,
    );
  }
  return { results, summary: lines.join("\n") };
}

async function frames() {
  const results = [];
  for (const url of urls) {
    const r = { url };
    try {
      const resp = await fetch(url, {
        redirect: "follow",
        headers: {
          "user-agent":
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        },
      });
      r.status = resp.status;
      Object.assign(r, frameVerdict(resp.headers));
    } catch (e) {
      r.error = String(e.message || e);
    }
    results.push(r);
    console.log(JSON.stringify(r));
  }
  const lines = [
    "| Site | Can show in Page tab | Why |",
    "|---|---|---|",
    ...results.map(
      (r) =>
        `| ${r.url} | ${r.error ? "unknown" : r.allowed ? "yes" : "no"} | ${r.error || r.why} |`,
    ),
  ];
  return { results, summary: lines.join("\n") };
}

const out = mode === "frames" ? await frames() : await snapshot();
await writeFile("out/results.json", JSON.stringify(out.results, null, 2));
await writeFile("out/summary.md", out.summary + "\n");
console.log("\n" + (await readFile("out/summary.md", "utf8")));
