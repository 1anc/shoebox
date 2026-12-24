import { createClient } from "@supabase/supabase-js";
import { expect, test } from "./diagnostics";
import { admin, BIG_EMAIL, clearTestUser, signInPath, testUserId } from "./test-user";

/**
 * Speed with a library as big as the owner's (about 9,000 bookmarks in about 160
 * categories, spec 5.1 and FILT-1). Small test libraries hid a sort that
 * timed out on the owner's imported library, so every list query is timed here,
 * as the test user (Row Level Security on), against staging.
 *
 * The big library belongs to its own account and stays in staging between
 * runs: it is made again only when it isn't exactly as below (Issue #60).
 * Nothing here changes it.
 */

const BOOKMARKS = 8_650;
const CATEGORIES = 161;
/** Generous for a free database reached from GitHub; FILT-1 aims at ~300 ms. */
const LIMIT_MS = 1_500;

const uuid = (prefix: string, n: number) =>
  `${prefix}-4000-8000-${n.toString(16).padStart(12, "0")}`;
// Ids of their own, so they never clash with the main test account's, which
// branches made before this change still fill with the old ids.
const catId = (n: number) => uuid("00000000-c100", n);
const bmId = (n: number) => uuid("00000000-b100", n);

/** The big library's account, with the library made first if it isn't all there. */
async function bigLibrary(): Promise<string> {
  const owner = await testUserId(BIG_EMAIL);
  const db = admin();
  const count = async (table: "bookmarks" | "categories") => {
    const { count, error } = await db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("owner_id", owner);
    if (error) throw new Error(`Couldn't count ${table}: ${error.message}`);
    return count;
  };
  if ((await count("bookmarks")) === BOOKMARKS && (await count("categories")) === CATEGORIES) {
    return owner;
  }
  await clearTestUser(owner);
  await seedBigLibrary(owner);
  return owner;
}

async function seedBigLibrary(owner: string) {
  const db = admin();
  // Three levels, like the owner's Raindrop collections.
  const cats = Array.from({ length: CATEGORIES }, (_, i) => ({
    id: catId(i + 1),
    name: `Big category ${i + 1}`,
    parent_id: i < 20 ? null : i < 100 ? catId((i % 20) + 1) : catId((i % 80) + 21),
    owner_id: owner,
  }));
  for (const level of [cats.slice(0, 20), cats.slice(20, 100), cats.slice(100)]) {
    const { error } = await db.from("categories").insert(level);
    if (error) throw new Error(`Couldn't add categories: ${error.message}`);
  }
  const sites = ["YouTube", "Reddit", "The Guardian", "GitHub", "Medium", "Wikipedia"];
  for (let start = 0; start < BOOKMARKS; start += 1_000) {
    const rows = [];
    const links = [];
    for (let i = start; i < Math.min(start + 1_000, BOOKMARKS); i++) {
      // Mostly Reddit posts, like a real library.
      const reddit = i % 8 < 5;
      const url = reddit
        ? `https://www.reddit.com/r/sub${i % 40}/comments/${i}/post_${i}/`
        : `https://site${i % 300}.example/articles/${i}-a-longer-slug-like-real-ones`;
      rows.push({
        id: bmId(i + 1),
        owner_id: owner,
        url,
        original_url: url,
        normalized_url: url.replace(/^https?:\/\/(www\.)?/, ""),
        title: `Saved page ${i}: a title about ${["bread", "homelab", "sleep", "travel"][i % 4]} and more`,
        type: reddit ? "reddit" : i % 7 === 0 ? "video" : "article",
        site_name: reddit ? "Reddit" : sites[i % sites.length],
        note: i % 6 === 0 ? `An excerpt from Raindrop, kept as the note. `.repeat(4) : "",
        saved_at: new Date(Date.now() - i * 3_600_000 * 7).toISOString(),
        last_opened_at: i % 9 === 0 ? new Date(Date.now() - i * 60_000).toISOString() : null,
        is_favorite: i % 50 === 0,
        status: i % 40 === 0 ? "archived" : "active",
        saved_via: "import",
        processing_state: i % 97 === 0 ? "needs_details" : "done",
      });
      // Most in one category, some in two, some in none (Inbox).
      if (i % 11 !== 0)
        links.push({
          bookmark_id: bmId(i + 1),
          category_id: catId((i % CATEGORIES) + 1),
          owner_id: owner,
        });
      if (i % 4 === 0 && (i * 7) % CATEGORIES !== i % CATEGORIES)
        links.push({
          bookmark_id: bmId(i + 1),
          category_id: catId(((i * 7) % CATEGORIES) + 1),
          owner_id: owner,
        });
    }
    const added = await db.from("bookmarks").insert(rows);
    if (added.error) throw new Error(`Couldn't add bookmarks: ${added.error.message}`);
    const linked = await db.from("bookmark_categories").insert(links);
    if (linked.error) throw new Error(`Couldn't add links: ${linked.error.message}`);
  }
}

/** A database client signed in as the big library's account, so Row Level Security applies. */
async function asBigUser() {
  const { data, error } = await admin().auth.admin.generateLink({
    type: "magiclink",
    email: BIG_EMAIL,
  });
  if (error) throw new Error(`Couldn't make a sign-in link: ${error.message}`);
  const key = process.env.STAGING_SECRET_KEY!;
  const anon = createClient("https://syoxeiavgbusdtgttuqy.supabase.co", key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const session = await anon.auth.verifyOtp({
    token_hash: data.properties.hashed_token,
    type: "email",
  });
  if (session.error || !session.data.session)
    throw new Error(`Couldn't sign in: ${session.error?.message}`);
  return createClient("https://syoxeiavgbusdtgttuqy.supabase.co", key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${session.data.session.access_token}` } },
  });
}

test("lists, sorts and filter counts stay quick with a library as big as the owner's", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await bigLibrary();
  const db = await asBigUser();
  const tz = "Europe/Paris";
  const f = (extra: Record<string, unknown> = {}) => ({
    place: "library",
    categories: [],
    types: [],
    sites: [],
    date: "",
    tz,
    favorite: false,
    notes: false,
    needs: false,
    archived: false,
    ...extra,
  });
  const cases: [string, () => PromiseLike<{ error: { message: string } | null }>][] = [];
  for (const sort of ["newest", "oldest", "opened", "title", "random"]) {
    cases.push([
      `list, sort ${sort}`,
      () =>
        db
          .rpc("filter_bookmarks", { filters: f(), query: "", sort, seed: "x", max_results: 200 })
          .select("id, bookmark_categories(category_id)"),
    ]);
  }
  cases.push([
    "list, Reddit this year",
    () =>
      db
        .rpc("filter_bookmarks", {
          filters: f({ types: ["reddit"], date: "year" }),
          query: "",
          sort: "newest",
          seed: "",
          max_results: 200,
        })
        .select("id"),
  ]);
  cases.push([
    "list, in a category",
    () =>
      db
        .rpc("filter_bookmarks", {
          filters: f({ place: catId(3) }),
          query: "",
          sort: "title",
          seed: "",
          max_results: 200,
        })
        .select("id"),
  ]);
  cases.push([
    "list, Inbox",
    () =>
      db
        .rpc("filter_bookmarks", {
          filters: f({ place: "inbox" }),
          query: "",
          sort: "oldest",
          seed: "",
          max_results: 200,
        })
        .select("id"),
  ]);
  cases.push([
    "list, search words",
    () =>
      db
        .rpc("filter_bookmarks", {
          filters: f(),
          query: "homelab",
          sort: "title",
          seed: "",
          max_results: 200,
        })
        .select("id"),
  ]);
  cases.push(["counts, Library", () => db.rpc("filter_counts", { filters: f(), query: "" })]);
  cases.push([
    "counts, Reddit on",
    () => db.rpc("filter_counts", { filters: f({ types: ["reddit"] }), query: "" }),
  ]);

  const timings: string[] = [];
  const slow: string[] = [];
  for (const [name, run] of cases) {
    await run(); // warm up once, as the owner's second tap would be
    const started = Date.now();
    const { error } = await run();
    const ms = Date.now() - started;
    if (error) throw new Error(`${name}: ${error.message}`);
    timings.push(`${name}: ${ms} ms`);
    if (ms > LIMIT_MS) slow.push(`${name}: ${ms} ms`);
  }
  console.log(`Big library timings (${BOOKMARKS} bookmarks):\n${timings.join("\n")}`);
  await test.info().attach("timings", { body: timings.join("\n") });

  await test.step("choosing a sort in the app updates the list", async () => {
    await page.goto(await signInPath(BIG_EMAIL));
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    for (const name of ["Title", "Oldest", "Last opened"]) {
      const started = Date.now();
      await page.getByRole("button", { name: /^Sort:/ }).click();
      await page.getByRole("menuitemradio", { name }).click();
      await expect(page.getByRole("button", { name: `Sort: ${name}` })).toBeVisible();
      // Only the list is marked busy while it loads (LoadingArea).
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
      console.log(`App: sort ${name} took ${Date.now() - started} ms`);
    }
  });

  expect(slow, "queries slower than the limit").toEqual([]);
});
