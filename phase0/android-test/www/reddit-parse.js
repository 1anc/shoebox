/*
 * Turns the raw Reddit answers saved by the phone's background job into a post,
 * a comment tree and a "Links mentioned" list, so the dashboard can report RED-1 to RED-3.
 * Works in the app's web view and in Node (for tests). HTML routes need a parseHTML(text)
 * function that returns a Document (DOMParser in the app).
 */
(function (root) {
  "use strict";

  const URL_RE = /https?:\/\/[^\s<>"'\])}]+/g;

  function cleanUrl(u) {
    return u.replace(/&amp;/g, "&").replace(/[.,;:!?*]+$/, "");
  }

  /** Every link in a piece of text, in order, without repeats. Markdown links included. */
  function extractLinks(text) {
    if (!text) return [];
    const found = [];
    for (const m of String(text).matchAll(URL_RE)) found.push(cleanUrl(m[0]));
    return [...new Set(found)];
  }

  /** Links worth listing under "Links mentioned": not Reddit's own user and subreddit pages. */
  function isMentionable(u) {
    return (
      !/^https?:\/\/([a-z]+\.)?reddit\.com\/(u|user|r\/[^/]+\/?$)/i.test(u) &&
      !/^https?:\/\/(www\.)?reddit\.com\/?$/.test(u)
    );
  }

  function firstUrl(text) {
    const m = String(text || "").match(/https?:\/\/[^\s<>"]+/);
    return m ? m[0].replace(/[).,;!?]+$/, "") : "";
  }

  function stripPrefix(id) {
    return id ? String(id).replace(/^t[13]_/, "") : id;
  }

  // ---------- Route "json" ----------

  function postTypeFromJson(d) {
    if (d.is_gallery) return "gallery";
    if (d.is_video || d.domain === "v.redd.it") return "video";
    if (d.post_hint === "image" || /^https:\/\/i\.(redd\.it|imgur\.com)\//.test(d.url || ""))
      return "image";
    if (d.is_self) return "text";
    return "link";
  }

  function parseJsonRoute(files) {
    const comments = new Map();
    let post = null;
    let moreLeft = 0;
    const addThing = (thing, parentFallback) => {
      if (!thing || !thing.data) return;
      const d = thing.data;
      if (thing.kind === "more") {
        moreLeft += d.count || (d.children ? d.children.length : 0);
        return;
      }
      if (thing.kind !== "t1") return;
      if (!comments.has(d.id)) {
        const parent =
          d.parent_id && d.parent_id.startsWith("t1_")
            ? stripPrefix(d.parent_id)
            : d.parent_id
              ? null
              : parentFallback;
        comments.set(d.id, {
          id: d.id,
          parent,
          author: d.author,
          score: d.score,
          created: d.created_utc,
          edited: !!d.edited,
          body: d.body || "",
          links: extractLinks(d.body),
        });
      }
      if (d.replies && d.replies.data) d.replies.data.children.forEach((c) => addThing(c, d.id));
    };
    const main = JSON.parse(files.main);
    const p = main[0].data.children[0].data;
    post = {
      title: p.title,
      subreddit: p.subreddit,
      author: p.author,
      body: p.selftext || "",
      type: postTypeFromJson(p),
      url: p.url,
      score: p.score,
      commentCount: p.num_comments,
      flair: p.link_flair_text || "",
      nsfw: !!p.over_18,
      created: p.created_utc,
      links: extractLinks(p.selftext).concat(p.is_self ? [] : [p.url]),
      images: countJsonImages(p),
    };
    main[1].data.children.forEach((c) => addThing(c, null));
    (files.cont || []).forEach((t) =>
      JSON.parse(t)[1].data.children.forEach((c) => addThing(c, null)),
    );
    (files.more || []).forEach((t) => {
      const things = JSON.parse(t).json.data.things || [];
      things.forEach((c) => addThing(c, null));
    });
    return { route: "json", post, comments, moreLeftAtLeast: moreLeft };
  }

  function countJsonImages(p) {
    if (p.media_metadata) return Object.keys(p.media_metadata).length;
    if (p.preview && p.preview.images) return p.preview.images.length;
    return /^https:\/\/i\.redd\.it\//.test(p.url || "") ? 1 : 0;
  }

  // ---------- Route "old" (old.reddit.com) ----------

  function textOf(el) {
    return el ? el.textContent.replace(/\s+\n/g, "\n").trim() : "";
  }

  function hrefsOf(el) {
    if (!el) return [];
    return [...el.querySelectorAll("a[href]")]
      .map((a) => a.getAttribute("href"))
      .filter((h) => /^https?:/.test(h))
      .map(cleanUrl);
  }

  function oldComment(el, parent) {
    const entry = el.querySelector(":scope > .entry");
    const md = entry && entry.querySelector(".usertext-body .md");
    const scoreEl = entry && entry.querySelector(".score.unvoted");
    const timeEl = entry && entry.querySelector("time[datetime]");
    const body = textOf(md);
    return {
      id: stripPrefix(el.getAttribute("data-fullname")),
      parent,
      author: el.getAttribute("data-author"),
      score: scoreEl ? parseInt(scoreEl.getAttribute("title"), 10) : null,
      created: timeEl ? Date.parse(timeEl.getAttribute("datetime")) / 1000 : null,
      edited: !!(entry && entry.querySelector(".edited-timestamp")),
      body,
      links: [...new Set(hrefsOf(md).concat(extractLinks(body)))],
    };
  }

  function addOldComments(doc, comments, topParent) {
    doc.querySelectorAll('.thing.comment, .thing[data-type="comment"]').forEach((el) => {
      const id = stripPrefix(el.getAttribute("data-fullname"));
      if (!id || comments.has(id)) return;
      const up =
        el.parentElement && el.parentElement.closest('.thing[data-type="comment"], .thing.comment');
      const parent = up ? stripPrefix(up.getAttribute("data-fullname")) : topParent;
      comments.set(id, oldComment(el, parent));
    });
  }

  function oldPostType(url, domain) {
    if (/\/gallery\//.test(url)) return "gallery";
    if (domain === "v.redd.it") return "video";
    if (/^i\.(redd\.it|imgur\.com)$/.test(domain)) return "image";
    if (/^self\./.test(domain) || /\/comments\//.test(url)) return "text";
    return "link";
  }

  function parseOldRoute(files, parseHTML) {
    const doc = parseHTML(files.main);
    const t = doc.querySelector('#siteTable .thing[data-type="link"], .thing.link');
    const comments = new Map();
    let post = null;
    if (t) {
      const md = t.querySelector(".expando .usertext-body .md");
      const url = t.getAttribute("data-url") || "";
      const body = textOf(md);
      post = {
        title: textOf(t.querySelector("a.title")),
        subreddit: t.getAttribute("data-subreddit"),
        author: t.getAttribute("data-author"),
        body,
        type: oldPostType(url, t.getAttribute("data-domain") || ""),
        url: url.startsWith("/") ? "https://www.reddit.com" + url : url,
        score: parseInt(t.getAttribute("data-score"), 10),
        commentCount: parseInt(t.getAttribute("data-comments-count"), 10),
        flair: textOf(t.querySelector(".linkflairlabel")),
        nsfw: t.getAttribute("data-nsfw") === "true",
        created: parseInt(t.getAttribute("data-timestamp"), 10) / 1000,
        links: [...new Set(hrefsOf(md).concat(extractLinks(body)))],
        images: t.querySelectorAll(".media-preview img, .gallery-tile img").length,
      };
    }
    const area = doc.querySelector(".commentarea") || doc;
    addOldComments(area, comments, null);
    (files.cont || []).forEach((html) => addOldComments(parseHTML(html), comments, "?"));
    (files.more || []).forEach((text) => {
      let things = [];
      try {
        things = JSON.parse(text).json.data.things || [];
      } catch (e) {
        return;
      }
      things.forEach((th) => {
        if (!th.data || !th.data.content) return;
        const d = parseHTML("<div>" + th.data.content + "</div>");
        const parent =
          th.data.parent && th.data.parent.startsWith("t1_") ? stripPrefix(th.data.parent) : null;
        addOldComments(d, comments, parent);
      });
    });
    return { route: "old", post, comments, moreLeftAtLeast: null };
  }

  // ---------- Route "new" (www.reddit.com) ----------

  /** querySelectorAll that also looks inside <template> elements, where Reddit may keep parts of the page. */
  function qsa(root, sel) {
    const out = [...root.querySelectorAll(sel)];
    root.querySelectorAll("template").forEach((t) => {
      if (t.content) out.push(...qsa(t.content, sel));
    });
    return out;
  }

  /** The first element matching sel inside a comment, but not inside one of its replies. */
  function ownChild(el, sel) {
    return [...el.querySelectorAll(sel)].find((x) => x.closest("shreddit-comment") === el) || null;
  }

  const NEW_POST_BODY = '[slot="text-body"], shreddit-post-text-body, [id$="-post-rtjson-content"]';
  const NEW_COMMENT_BODY = '[slot="comment"], [id$="-comment-rtjson-content"]';

  /** Last resort when the page structure is unexpected: read comment attributes straight from the text. */
  function regexComments(text, comments) {
    for (const m of String(text).matchAll(/<shreddit-comment\b([^>]*)>/g)) {
      const attr = (n) => {
        const a = new RegExp("\\s" + n + '="([^"]*)"').exec(m[1]);
        return a ? a[1] : null;
      };
      const id = stripPrefix(attr("thingid"));
      if (!id || comments.has(id)) continue;
      const parent = attr("parentid");
      comments.set(id, {
        id,
        parent: parent && parent.startsWith("t1_") ? stripPrefix(parent) : null,
        author: attr("author"),
        score: parseInt(attr("score"), 10),
        created: null,
        edited: false,
        body: "",
        links: [],
        fromText: true,
      });
    }
  }

  function parseNewRoute(files, parseHTML) {
    const doc = parseHTML(files.main);
    const p = qsa(doc, "shreddit-post")[0];
    const comments = new Map();
    let post = null;
    if (p) {
      const bodyEl = qsa(doc, NEW_POST_BODY)[0] || null;
      const body = textOf(bodyEl);
      const sub = (p.getAttribute("subreddit-prefixed-name") || "").replace(/^r\//, "");
      const type = (p.getAttribute("post-type") || "").toLowerCase();
      post = {
        title: p.getAttribute("post-title"),
        subreddit: sub,
        author: p.getAttribute("author"),
        body,
        type: type === "self" ? "text" : type === "multi_media" ? "gallery" : type,
        url: p.getAttribute("content-href"),
        score: parseInt(p.getAttribute("score"), 10),
        commentCount: parseInt(p.getAttribute("comment-count"), 10),
        flair: textOf(qsa(doc, "shreddit-post-flair")[0]),
        nsfw: p.hasAttribute("nsfw"),
        created: Date.parse(p.getAttribute("created-timestamp")) / 1000,
        links: [...new Set(hrefsOf(bodyEl).concat(extractLinks(body)))],
        images: p.querySelectorAll('img[src*="redd.it"]').length,
      };
    }
    const add = (d) =>
      qsa(d, "shreddit-comment").forEach((el) => {
        const id = stripPrefix(el.getAttribute("thingid"));
        if (!id || comments.has(id)) return;
        const bodyEl = ownChild(el, NEW_COMMENT_BODY);
        const body = textOf(bodyEl);
        const parent = el.getAttribute("parentid");
        comments.set(id, {
          id,
          parent: parent && parent.startsWith("t1_") ? stripPrefix(parent) : null,
          author: el.getAttribute("author"),
          score: parseInt(el.getAttribute("score"), 10),
          created: null,
          edited: false,
          body,
          links: [...new Set(hrefsOf(bodyEl).concat(extractLinks(body)))],
        });
      });
    add(doc);
    (files.more || []).forEach((html) => add(parseHTML(html)));
    // If the page held comments the DOM didn't show us, fall back to reading their attributes as text.
    [files.main, ...(files.more || [])].forEach((t) => regexComments(t, comments));
    const fromText = [...comments.values()].filter((c) => c.fromText).length;
    return { route: "new", post, comments, moreLeftAtLeast: null, commentsWithoutText: fromText };
  }

  // ---------- Summary ----------

  /** Depth from the parent chain, orphan count (parent missing) and the "Links mentioned" list. */
  function summarize(result) {
    const { post, comments } = result;
    let maxDepth = 0;
    let orphans = 0;
    const depthOf = (c, seen = 0) => {
      if (!c.parent) return 0;
      const p = comments.get(c.parent);
      if (!p || seen > 200) return -1;
      const d = depthOf(p, seen + 1);
      return d < 0 ? -1 : d + 1;
    };
    for (const c of comments.values()) {
      const d = depthOf(c);
      if (d < 0) orphans++;
      else maxDepth = Math.max(maxDepth, d);
    }
    const links = new Map();
    (post ? post.links : []).forEach((u) => links.set(u, "post"));
    for (const c of comments.values())
      c.links.forEach((u) => {
        if (!links.has(u)) links.set(u, c.id);
      });
    const mentioned = [...links.entries()]
      .filter(([u]) => isMentionable(u))
      .map(([url, from]) => ({ url, from }));
    return {
      route: result.route,
      post: post && { ...post, body: post.body.slice(0, 300) },
      commentsCaptured: comments.size,
      commentsOnReddit: post ? post.commentCount : null,
      maxDepth: maxDepth + (comments.size ? 1 : 0),
      orphans,
      moreLeftAtLeast: result.moreLeftAtLeast,
      commentsWithoutText: result.commentsWithoutText || 0,
      linksMentioned: mentioned,
    };
  }

  /** RED-1: did we get the right title, subreddit, body (for text posts) and images (for image posts)? */
  function red1Check(s) {
    const p = s.post;
    if (!p) return { pass: false, why: "no post found" };
    const missing = [];
    if (!p.title) missing.push("title");
    if (!p.subreddit) missing.push("subreddit");
    if (p.type === "text" && !p.body) missing.push("body");
    if ((p.type === "image" || p.type === "gallery") && !p.images) missing.push("images");
    return {
      pass: missing.length === 0,
      why: missing.length ? "missing " + missing.join(", ") : "ok",
    };
  }

  const api = {
    regexComments,
    extractLinks,
    isMentionable,
    firstUrl,
    parseJsonRoute,
    parseOldRoute,
    parseNewRoute,
    summarize,
    red1Check,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RedditParse = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
