import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const scheme of ["light", "dark"] as const) {
  test(`Design system page passes the accessibility scan (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/design");
    await expect(page.getByRole("heading", { name: "Design system" })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });
}

test("uses the bundled fonts", async ({ page }) => {
  await page.goto("/design");
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() => [
    document.fonts.check('16px "Hanken Grotesk Variable"'),
    document.fonts.check('16px "Literata Variable"'),
  ]);
  expect(loaded).toEqual([true, true]);
});

test("the dropdown menu opens and shows its items", async ({ page }) => {
  await page.goto("/design");
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: "Move to Trash" })).toBeVisible();
});

test.describe("Shoebox components", () => {
  test("the category picker finds by part of a name and creates in one tap (SAVE-9)", async ({
    page,
  }) => {
    await page.goto("/design");
    const field = page.getByRole("textbox", { name: "Search or create a category" });
    await field.fill("bre");
    const matches = page.getByRole("list", { name: "Matching categories" });
    await expect(matches.getByRole("button", { name: /Bread/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await field.fill("Pastry");
    await page.getByRole("button", { name: "Create “Pastry”" }).click();
    await expect(field).toHaveValue("");
    await expect(page.getByRole("button", { name: "Pastry", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText("Ticked: 2")).toBeVisible();
  });

  test("Browse all shows the tree and says what is ticked inside a closed branch", async ({
    page,
  }) => {
    await page.goto("/design");
    await page.getByRole("button", { name: "Browse all" }).click();
    const tree = page.getByRole("list", { name: "All categories" });
    await expect(tree.getByRole("button", { name: /Food.*\(1\) ticked inside/ })).toBeVisible();
    await tree.getByRole("button", { name: "Expand Food" }).click();
    await tree.getByRole("button", { name: "Expand Recipes" }).click();
    await expect(tree.getByRole("button", { name: /^Bread/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("red buttons are outlined; only the final confirm is solid red (#77)", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/design");
    const look = (name: string) =>
      page.getByRole("button", { name, exact: true }).evaluate((el) => {
        const s = getComputedStyle(el);
        return { text: s.color, fill: s.backgroundColor, border: s.borderTopWidth };
      });
    const everyday = await look("Sign out");
    const final = await look("Delete forever");
    expect(everyday.text).toBe(final.fill); // red text, the same red as the final button
    expect(everyday.fill).not.toBe(final.fill); // but not filled red
    expect(everyday.border).not.toBe("0px"); // outlined like a normal button
  });

  test("filter chips turn on and off", async ({ page }) => {
    await page.goto("/design");
    const favorites = page.getByRole("button", { name: "Favorites" });
    await expect(favorites).toHaveAttribute("aria-pressed", "false");
    await favorites.click();
    await expect(favorites).toHaveAttribute("aria-pressed", "true");
  });

  test("the search field clears with the × and then shows the shortcut", async ({ page }) => {
    await page.goto("/design");
    const field = page.getByRole("textbox", { name: "Search bookmarks" });
    await expect(field).toHaveValue("sourdough");
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(field).toHaveValue("");
    await expect(page.locator("kbd", { hasText: "/" })).toBeVisible();
  });

  test("a tag's × removes it", async ({ page }) => {
    await page.goto("/design");
    await page.getByRole("button", { name: "Remove tag recipe" }).click();
    await expect(page.getByRole("button", { name: "Remove tag recipe" })).toHaveCount(0);
  });

  test("the segmented control keeps one option chosen, with flex widths", async ({ page }) => {
    await page.goto("/design");
    const group = page.getByRole("radiogroup", { name: "Time range" });
    const year = group.getByRole("radio", { name: "Year" });
    await year.click();
    await expect(year).toHaveAttribute("aria-checked", "true");
    await year.click(); // pressing it again doesn't leave nothing chosen
    await expect(year).toHaveAttribute("aria-checked", "true");
    const widths = await group
      .getByRole("radio")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(new Set(widths.map(Math.round)).size).toBeGreaterThan(1);
  });

  test("the selected tab's underline sits on the grey line", async ({ page }) => {
    await page.goto("/design");
    const list = page.getByRole("tablist", { name: "Bookmark views" });
    await list.getByRole("tab", { name: "Details" }).click();
    await expect(page.getByText("Categories, tags and notes.")).toBeVisible();
    const tab = await list.getByRole("tab", { name: "Details" }).boundingBox();
    const bar = await list.boundingBox();
    expect(tab && bar && Math.abs(tab.y + tab.height - (bar.y + bar.height))).toBeLessThanOrEqual(
      1,
    );
  });
});
