import { join } from "node:path";
import { expect, test } from "./diagnostics";
import { admin, resetTestUser, seedBookmarks, seedCategories, signInPath } from "./test-user";

/**
 * The category picker's guesses against the staging database (spec 2.1,
 * Issue #137), in a small made-up library where Shopping is by far the biggest
 * and was used last. A page from a known site is offered that site's category,
 * a page from a new site the one that shares its words (the owner's report,
 * 2026-12-24), and a page nothing fits gets no chips at all.
 */

const id = (kind: "c" | "b", n: number) =>
  `00000000-0000-4000-8000-0000${kind}137${String(n).padStart(4, "0")}`;
const NAMES = [
  "Shopping",
  "Baking",
  "Robots at home",
  "Berries",
  "Cycling",
  "Films",
  "Health",
  "Plants",
];
const [SHOPPING, BAKING, ROBOTS] = NAMES.map((_, n) => id("c", n));

const filed: [category: string, url: string, title: string][] = [
  [BAKING!, "https://www.loaf.example/1", "Sourdough hydration for beginners"],
  [ROBOTS!, "https://robots.example/1", "Robots that sort the laundry"],
  [ROBOTS!, "https://robots.example/2", "Teach a robot to fold"],
  [ROBOTS!, "https://robots.example/3", "Folding machines, and a robot for each"],
  ...Array.from({ length: 40 }, (_, n): [string, string, string] => [
    SHOPPING!,
    `https://shop.example/${n}`,
    `Your new lamp, number ${n}`,
  ]),
];
const inbox: [url: string, title: string][] = [
  ["https://loaf.example/9", "Zxqv from a known site"],
  ["https://new.example/", "Laundry machines that fold like a robot"],
  ["https://other.example/", "Qwyx"],
];

test("the picker guesses from the page on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(
    owner,
    NAMES.map((name, n) => ({ id: id("c", n), name, parent_id: null })),
  );
  await seedBookmarks(owner, [
    ...filed.map(([, url, title], n) => ({ id: id("b", n), url, title })),
    ...inbox.map(([url, title], n) => ({ id: id("b", 100 + n), url, title })),
  ]);
  const { error } = await admin()
    .from("bookmark_categories")
    .insert(
      filed.map(([category_id], n) => ({
        owner_id: owner,
        bookmark_id: id("b", n),
        category_id,
        added_at: new Date(Date.UTC(2026, 0, 1, n)).toISOString(),
      })),
    );
  expect(error).toBeNull();

  await page.goto(await signInPath());
  const picker = page.getByRole("dialog", { name: "Categories" });
  for (const [title, chips] of [
    [/Zxqv from a known site/, ["Browse all", "Baking"]],
    [/Laundry machines/, ["Browse all", "Robots at home"]],
    [/Qwyx/, ["Browse all"]],
  ] as const) {
    // The Inbox shows only the three pages asked about.
    await page.goto("/inbox");
    await page.getByRole("button", { name: title }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Add a category" }).click();
    await expect(picker.locator("button[aria-pressed]")).toHaveText([...chips]);
    // Nothing may join later either.
    await page.waitForTimeout(1500);
    await expect(picker.locator("button[aria-pressed]")).toHaveText([...chips]);
    if (chips[1] === "Robots at home")
      await page.screenshot({
        path: join(import.meta.dirname, "results/screens", "category-guesses.png"),
      });
  }
});
