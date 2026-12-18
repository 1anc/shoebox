import test from "node:test";
import assert from "node:assert";
import { frameVerdict, postTitleCheck } from "../frames.js";

const h = (o) => new Headers(o);

test("VIEW-1 input: X-Frame-Options DENY or SAMEORIGIN means the Page tab needs its fallback", () => {
  assert.equal(frameVerdict(h({ "x-frame-options": "DENY" })).allowed, false);
  assert.equal(frameVerdict(h({ "x-frame-options": "SAMEORIGIN" })).allowed, false);
});

test("CSP frame-ancestors wins over X-Frame-Options, and only * allows our app", () => {
  assert.equal(
    frameVerdict(
      h({
        "content-security-policy": "default-src 'self'; frame-ancestors 'self' https://x.example",
      }),
    ).allowed,
    false,
  );
  assert.equal(
    frameVerdict(h({ "content-security-policy": "frame-ancestors *", "x-frame-options": "DENY" }))
      .allowed,
    true,
  );
});

test("no blocking header means the site can be shown", () => {
  assert.equal(frameVerdict(h({})).allowed, true);
});

test("a saved copy counts as showing the post when the title is in it", () => {
  assert.equal(
    postTitleCheck("r/espresso\nBest budget   grinder?\n12 comments", "Best budget grinder?"),
    true,
  );
  assert.equal(postTitleCheck("Blocked", "Best budget grinder?"), false);
});
