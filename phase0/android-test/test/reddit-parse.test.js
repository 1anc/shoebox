"use strict";
const test = require("node:test");
const assert = require("node:assert");
const P = require("../www/reddit-parse.js");

const c = (id, parent, body, replies) => ({
  kind: "t1",
  data: {
    id,
    parent_id: parent,
    body,
    author: "a_" + id,
    score: 1,
    created_utc: 1,
    edited: false,
    replies: replies ? { data: { children: replies } } : "",
  },
});

const main = JSON.stringify([
  {
    data: {
      children: [
        {
          data: {
            title: "Best budget espresso grinder?",
            subreddit: "espresso",
            author: "op",
            selftext: "See https://example.com/review.",
            is_self: true,
            url: "https://www.reddit.com/r/espresso/comments/abc123/x/",
            score: 10,
            num_comments: 4,
            link_flair_text: "Question",
            over_18: false,
            created_utc: 1700000000,
          },
        },
      ],
    },
  },
  {
    data: {
      children: [
        c("c1", "t3_abc123", "Top comment", [
          c("c2", "t1_c1", "Reply with [a link](https://grinders.example/deep)", []),
          { kind: "more", data: { count: 1, children: ["c3"], parent_id: "t1_c1" } },
        ]),
      ],
    },
  },
]);
const more = JSON.stringify({
  json: { data: { things: [c("c3", "t1_c1", "Loaded from load more https://found.example/x")] } },
});

test('JSON route builds the comment tree, including "load more" replies', () => {
  const s = P.summarize(P.parseJsonRoute({ main, more: [more] }));
  assert.equal(s.post.title, "Best budget espresso grinder?");
  assert.equal(s.post.subreddit, "espresso");
  assert.equal(s.post.type, "text");
  assert.equal(s.commentsCaptured, 3);
  assert.equal(s.orphans, 0);
  assert.equal(s.maxDepth, 2);
});

test("RED-3: links in the post and in comments appear under Links mentioned", () => {
  const s = P.summarize(P.parseJsonRoute({ main, more: [more] }));
  const urls = s.linksMentioned.map((l) => l.url);
  assert.deepStrictEqual(urls, [
    "https://example.com/review",
    "https://grinders.example/deep",
    "https://found.example/x",
  ]);
  assert.equal(s.linksMentioned[1].from, "c2");
});

test("RED-1 check: a text post needs title, subreddit and body", () => {
  const s = P.summarize(P.parseJsonRoute({ main }));
  assert.equal(P.red1Check(s).pass, true);
  s.post.body = "";
  assert.match(P.red1Check(s).why, /body/);
});

test("extractLinks trims trailing punctuation and skips repeats", () => {
  assert.deepStrictEqual(
    P.extractLinks(
      "see https://a.example/x. and (https://a.example/x) https://b.example?q=1&amp;r=2",
    ),
    ["https://a.example/x", "https://b.example?q=1&r=2"],
  );
});

test("Reddit user and subreddit pages are not listed as mentioned links", () => {
  assert.equal(P.isMentionable("https://www.reddit.com/user/someone"), false);
  assert.equal(P.isMentionable("https://www.reddit.com/r/espresso/"), false);
  assert.equal(P.isMentionable("https://www.reddit.com/r/espresso/comments/abc/x/"), true);
});

test('firstUrl finds the link in shared "title + link" text', () => {
  assert.equal(
    P.firstUrl("Great thread https://www.reddit.com/r/x/s/AbC123 via app"),
    "https://www.reddit.com/r/x/s/AbC123",
  );
});

test("new reddit: comment attributes are read from the page text when the page structure is unexpected", () => {
  const comments = new Map();
  P.regexComments(
    '<shreddit-comment author="a" thingid="t1_c1" depth="0" score="5"></shreddit-comment>' +
      '<shreddit-comment author="b" thingid="t1_c2" parentid="t1_c1" depth="1" score="2">',
    comments,
  );
  assert.equal(comments.size, 2);
  assert.equal(comments.get("c2").parent, "c1");
  assert.equal(comments.get("c1").parent, null);
});
