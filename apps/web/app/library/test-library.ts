import type { LibraryBookmark, LibraryCategory } from "./types";

/**
 * Made-up bookmarks for the browser tests, which run without Supabase. They
 * show only when SHOEBOX_TEST_LIBRARY is "1" (set in playwright.config.ts)
 * and the copy has no Supabase, so never in previews or live.
 */
export const testLibrary: LibraryBookmark[] = [
  {
    id: "levain",
    title: "How to keep a sourdough starter alive when you bake once a week",
    url: "https://www.theperfectloaf.com/keeping-a-starter/",
    site: "theperfectloaf.com",
    type: "article",
    savedAt: "2026-12-12T08:30:00Z",
    savedVia: "extension",
    categories: [{ id: "bread", name: "Bread", icon: "croissant" }],
    tags: [
      { id: "tag-sourdough", name: "sourdough" },
      { id: "tag-recipe", name: "recipe", ai: true },
    ],
    note: "Try the fridge method in January.",
    favorite: true,
    canFrame: false,
  },
  {
    id: "homelab",
    title: "My homelab rack after two years: power draw, noise and what I'd change",
    url: "https://www.reddit.com/r/homelab/comments/1abcd/",
    site: "r/homelab",
    type: "reddit",
    description: "A 12U rack with a quiet NAS, a UPS and three mini PCs.",
    savedAt: "2026-12-11T19:05:00Z",
    categories: [{ id: "homelab", name: "Homelab", icon: "server" }],
    tags: [{ id: "tag-power", name: "power", ai: true }],
    canFrame: false,
  },
  {
    id: "nature",
    title: "Sleep spindles and memory: a decade of findings",
    url: "https://www.nature.com/articles/example",
    site: "nature.com",
    type: "article",
    // Shows the "Needs details" label and banner in the browser tests.
    needsDetails: true,
    savedAt: "2026-12-10T11:00:00Z",
    categories: [
      { name: "Science", icon: "flask-conical" },
      { name: "Sleep", icon: "bed" },
    ],
    tags: [],
    canFrame: true,
  },
  {
    id: "cafes",
    title: "Quiet cafés in Belleville for working",
    url: "https://www.allaboutberlin.com/guides/cafes",
    site: "allaboutberlin.com",
    type: "article",
    savedAt: "2026-12-08T15:20:00Z",
    categories: [{ name: "Paris", icon: "landmark" }],
    tags: [{ id: "tag-cafe", name: "cafe" }],
    canFrame: false,
  },
  {
    id: "note-gift",
    title: "Gift ideas for Mum",
    url: "",
    site: "",
    type: "note",
    savedAt: "2026-12-05T21:10:00Z",
    categories: [],
    tags: [],
    note: "Gift ideas for Mum\nThe blue merino scarf from the market.",
    canFrame: false,
  },
  {
    id: "mobility",
    title: "10-minute hip mobility routine",
    url: "https://www.youtube.com/watch?v=example",
    site: "youtube.com",
    type: "video",
    savedAt: "2026-11-29T07:45:00Z",
    categories: [{ name: "Fitness", icon: "dumbbell" }],
    tags: [],
    canFrame: false,
  },
];

const testTrashedScopes = new Map<string, Set<string>>();

/**
 * Test categories moved to Trash by the test that sent this request (its
 * `shoebox-test` cookie), so the screens react the way they do with a real
 * database. Kept only in the server's memory; empty again after a restart.
 */
export async function testTrashed(): Promise<Set<string>> {
  const { cookies } = await import("next/headers");
  const scope = (await cookies()).get("shoebox-test")?.value ?? "";
  let trashed = testTrashedScopes.get(scope);
  if (!trashed) testTrashedScopes.set(scope, (trashed = new Set()));
  return trashed;
}

type TestChange = {
  favorite?: boolean;
  archived?: boolean;
  trashed?: boolean;
  /** When it went to Trash, by the server's clock (deleted_at). */
  trashedAt?: string;
  /** Deleted forever from Trash. */
  gone?: boolean;
  /** The bookmark's tags after adding or removing some. */
  tags?: LibraryBookmark["tags"];
  /** The bookmark's categories after the picker or Select many changed them. */
  categories?: LibraryBookmark["categories"];
  /** The bookmark's note after "+ New" added to it. */
  note?: string;
};

/**
 * Changes made to test bookmarks while the browser tests run (star, archive,
 * Trash), so the screens react the way they do with a real database. Kept
 * only in the server's memory. Tests that change things set their own
 * `shoebox-test` cookie, so tests running side by side don't see each
 * other's changes.
 */
const testScopes = new Map<string, Map<string, TestChange>>();

/**
 * A slow or failing server, for the browser tests that check every action
 * shows at once (architecture pattern 14). The `shoebox-slow` cookie holds
 * how long the server takes, in milliseconds; `shoebox-fail` makes it refuse.
 * Answers whether to refuse. Only test changes read these.
 */
export async function testServerMood(): Promise<{ fail: boolean }> {
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  const slow = Math.min(Number(jar.get("shoebox-slow")?.value) || 0, 10_000);
  if (slow > 0) await new Promise((r) => setTimeout(r, slow));
  return { fail: jar.get("shoebox-fail")?.value === "1" };
}

/** Categories each test created (by its `shoebox-test` cookie), kept like its changes. */
const testMadeScopes = new Map<string, LibraryCategory[]>();

/**
 * The categories the test that sent this request has created. Only tests with
 * their own `shoebox-test` cookie keep them, so the others never see each
 * other's new categories.
 */
export async function testMadeCategories(): Promise<LibraryCategory[]> {
  const { cookies } = await import("next/headers");
  const scope = (await cookies()).get("shoebox-test")?.value ?? "";
  if (!scope) return [];
  let made = testMadeScopes.get(scope);
  // A long-running test server forgets old tests' categories rather than grow.
  if (!made && testMadeScopes.size > 200) testMadeScopes.clear();
  if (!made)
    testMadeScopes.set(scope, (made = scope.startsWith("big-") ? bigTestCategories() : []));
  return made;
}

/**
 * About as many categories as the owner's library (spec 5.1: ~160, nested up to
 * three levels, some with long names), for tests whose `shoebox-test` scope
 * starts with "big-", so screens are tried with realistic amounts too.
 */
export function bigTestCategories(): LibraryCategory[] {
  const topics = [
    "Cooking and baking at home",
    "Homelab",
    "Travel plans",
    "Photography",
    "Health",
    "Woodworking projects for the garden",
    "Money",
    "Music",
    "Reading list",
    "Work",
    "Kids",
    "Garden",
    "Cycling",
    "Design inspiration",
    "Programming",
    "Climbing",
  ];
  const all: LibraryCategory[] = [];
  const add = (id: string, name: string, parent: string | null) =>
    all.push({ id, name, parent_id: parent, icon: "", pinned: false, count: all.length % 7 });
  topics.forEach((topic, t) => {
    add(`big-${t}`, topic, null);
    for (let c = 0; c < 4; c++) {
      add(`big-${t}-${c}`, `${topic.split(" ")[0] ?? topic} idea ${c + 1}`, `big-${t}`);
      for (let g = 0; g < 1 + (c % 2); g++)
        add(
          `big-${t}-${c}-${g}`,
          `Deeper ${(topic.split(" ")[0] ?? topic).toLowerCase()} note ${g + 1}`,
          `big-${t}-${c}`,
        );
    }
  });
  return all;
}

/** The changes of the test that sent this request. */
export async function testChanges(): Promise<Map<string, TestChange>> {
  const { cookies } = await import("next/headers");
  const scope = (await cookies()).get("shoebox-test")?.value ?? "";
  let changes = testScopes.get(scope);
  if (!changes) testScopes.set(scope, (changes = new Map()));
  return changes;
}

/** The test library with this test's changes applied. */
export async function changedTestLibrary(): Promise<(LibraryBookmark & TestChange)[]> {
  const changes = await testChanges();
  return testLibrary.map((b) => ({ ...b, ...changes.get(b.id) })).filter((b) => !b.gone);
}

/** Made-up category guesses, per bookmark (api/category-guesses). */
export const testGuesses: Record<string, string[]> = {
  homelab: ["homelab", "travel"],
  "note-gift": [],
};
