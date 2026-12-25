import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { AFTER_SERVER, AT_ONCE, slowServer } from "./support/instant";

// Spec 2.1 and 4.4: new categories the AI suggests, in the picker on the
// Details tab. The made-up ones are `testIdeas` in app/library/test-library.ts:
// "Power backup" inside Homelab, and "Stretching" at the top level.

test.beforeEach(async ({ page }, info) => {
  // Its own copy of the test library, because these tests change it.
  const value = `ideas-${info.project.name}-${info.testId}-${info.retry}-${Date.now()}`;
  await page.context().addCookies([{ name: "shoebox-test", value, url: "http://localhost:3100" }]);
});

async function openPicker(page: Page, row = /homelab rack/) {
  await page.getByRole("button", { name: row }).click();
  await page
    .getByRole("region", { name: "Bookmark" })
    .getByRole("tab", { name: /Details/ })
    .click();
  return reopen(page);
}

async function reopen(page: Page) {
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("button", { name: /^(Change|Add a category)$/ }).click();
  return page.getByRole("dialog", { name: "Categories" });
}

const IDEA = "Add new category Power backup in Homelab (suggested)";

test("a suggested new category is made and added in one press", async ({ page }) => {
  await page.goto("/");
  const picker = await openPicker(page);
  const idea = picker.getByRole("button", { name: IDEA });
  await expect(idea).toBeVisible();
  const scan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);

  await slowServer(page);
  await idea.click();
  const made = picker.getByRole("button", { name: "Homelab › Power backup" });
  await expect(made).toHaveAttribute("aria-pressed", "true", AT_ONCE);
  await expect(idea).toHaveCount(0, AT_ONCE);
  await expect(picker.getByRole("status")).toContainText("Created “Power backup” in Homelab");
  // Nothing hangs over the edge, on the narrowest phone either.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: size.height });
  const edge = await picker.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(edge).toBeLessThanOrEqual(0);
  await page.setViewportSize(size);
  await picker.getByRole("button", { name: "Done" }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await expect(panel.getByText("Power backup")).toBeVisible(AT_ONCE);

  // Still there once the server has answered, and not suggested again.
  await page.waitForTimeout(AFTER_SERVER.timeout);
  await expect(panel.getByText("Power backup")).toBeVisible();
  await reopen(page);
  await expect(picker.getByRole("button", { name: "Homelab › Power backup" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(idea).toHaveCount(0);
});

test("taken back before closing, the new category goes and the suggestion waits", async ({
  page,
}) => {
  await page.goto("/");
  const picker = await openPicker(page);
  await picker.getByRole("button", { name: IDEA }).click();
  const made = picker.getByRole("button", { name: "Homelab › Power backup" });
  await made.click();
  await expect(made).toHaveAttribute("aria-pressed", "false");
  await expect(picker.getByRole("status")).toHaveCount(0);
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "Bookmark" })).not.toContainText("Power backup");
  await reopen(page);
  await expect(picker.getByRole("button", { name: IDEA })).toBeVisible();
  await expect(made).toHaveCount(0);
});

test("× skips a suggested new category at once, and a refusal brings it back", async ({ page }) => {
  await page.goto("/");
  let picker = await openPicker(page, /hip mobility/);
  const idea = picker.getByRole("button", { name: "Add new category Stretching (suggested)" });
  await expect(idea).toBeVisible();
  await slowServer(page, { fail: true });
  await picker.getByRole("button", { name: "Skip new category Stretching" }).click();
  await expect(idea).toHaveCount(0, AT_ONCE);
  await expect(idea).toBeVisible(AFTER_SERVER);
  await expect(page.getByText("Couldn't skip that. Try again.")).toBeVisible();

  await page.context().clearCookies({ name: "shoebox-fail" });
  await picker.getByRole("button", { name: "Skip new category Stretching" }).click();
  await picker.getByRole("button", { name: "Done" }).click();
  picker = await reopen(page);
  await expect(picker.getByRole("button", { name: "Browse all" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(idea).toHaveCount(0);
});

test("after the server refuses, the rest of the choices still go through", async ({ page }) => {
  await page.goto("/");
  const picker = await openPicker(page);
  const idea = picker.getByRole("button", { name: IDEA });
  await slowServer(page, { fail: true });
  await idea.click();
  await expect(picker.getByRole("status")).toBeVisible(AT_ONCE);
  // The new category goes again, with its "Created" line, and can be tried again.
  await expect(idea).toBeVisible(AFTER_SERVER);
  await expect(picker.getByRole("status")).toHaveCount(0);

  await page.context().clearCookies({ name: "shoebox-fail" });
  await page.context().clearCookies({ name: "shoebox-slow" });
  await idea.click();
  await picker.getByRole("button", { name: "Travel" }).click();
  const sent = page.waitForRequest(
    (r) => r.method() === "POST" && (r.postData() ?? "").includes('"travel"'),
  );
  await picker.getByRole("button", { name: "Done" }).click();
  // The bookmark's id, then exactly three categories: none that was refused.
  const [, ids] = JSON.parse((await sent).postData()!) as [string, string[]];
  expect(ids).toHaveLength(3);
  const panel = page.getByRole("region", { name: "Bookmark" });
  await expect(panel.getByText("Power backup")).toBeVisible();
  await expect(panel.getByText("Travel")).toBeVisible();
});

test("long names stay inside, and nothing moves when one is added", async ({ page }) => {
  const name = "Backup power, batteries and generators for the whole house and garden shed";
  await page.route("**/api/category-ideas/*", (route) =>
    route.fulfill({ json: { ideas: [{ id: "long", name, parentId: "homelab" }] } }),
  );
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const picker = await openPicker(page);
  const idea = picker.getByRole("button", { name: new RegExp(`Add new category ${name}`) });
  await expect(idea).toHaveAttribute("title", "New category in Homelab · tap to add");
  const inside = () => picker.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await inside()).toBeLessThanOrEqual(0);
  const browse = picker.getByRole("button", { name: "Browse all" });
  await page.waitForTimeout(300);
  const before = await browse.boundingBox();
  await idea.click();
  await expect(picker.getByRole("status")).toBeVisible();
  expect(await inside()).toBeLessThanOrEqual(0);
  expect((await browse.boundingBox())!.y).toBe(before!.y);
});

test("typing part of its name finds a suggested new category", async ({ page }) => {
  await page.goto("/");
  const picker = await openPicker(page);
  await expect(picker.getByRole("button", { name: IDEA })).toBeVisible();
  const box = picker.getByPlaceholder("Search or create a category");
  await box.fill("zzz");
  await expect(picker.getByRole("button", { name: IDEA })).toHaveCount(0);
  await box.fill("backup");
  await picker.getByRole("button", { name: IDEA }).click();
  await expect(box).toHaveValue("");
  await expect(picker.getByRole("button", { name: "Homelab › Power backup" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
