import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "./diagnostics";
import { resetTestUser, signInPath } from "./test-user";

/**
 * The Raindrop import on a real preview (spec 8.0, 8.1), against the staging
 * database: dry run, import by the background worker, count check,
 * spot-check, the imported categories in the sidebar, then Undo.
 */

const sample = fileURLToPath(
  new URL("../../../tests/fixtures/raindrop/raindrop-sample.csv", import.meta.url),
);
const shot = (page: Page, name: string) =>
  page.screenshot({
    path: join(import.meta.dirname, "results/screens", `${name}.png`),
    fullPage: true,
  });

test("importing a Raindrop export works on the preview", async ({ page }) => {
  await resetTestUser();
  await page.goto(await signInPath());
  await page.goto("/import");

  const dry = page.getByRole("region", { name: "Dry run" });
  await test.step("dry run", async () => {
    await page.getByLabel("Raindrop export file").setInputFiles(sample);
    await expect(dry).toContainText("19 found: 17 new, 2 already saved");
    await shot(page, "import-1-dry-run");
  });

  const done = page.getByRole("region", { name: "Import finished" });
  await test.step("import, count check and spot-check", async () => {
    await dry.getByRole("button", { name: "Import 19 rows" }).click();
    await expect(done).toContainText("17 new, 2 merged, 0 skipped, of 19 rows", {
      timeout: 90_000,
    });
    // 12 categories hold bookmarks directly; Self and Travel › Trips are only parents.
    await expect(done).toContainText("Count check: all 12 categories");
    await expect(done.getByRole("region", { name: "Spot-check" })).toBeVisible();
    await shot(page, "import-2-finished");
  });

  const nav = page.getByRole("navigation", { name: "Main" });
  await test.step("the imported categories and bookmarks show in the library", async () => {
    await done.getByRole("link", { name: "Open the library" }).click();
    // Here the app runs on the check's own machine, so the import's
    // background jobs (details, icons for 17 bookmarks) run in the same
    // server as the Library page, and can hold it up for more than the usual
    // 5 seconds. On Vercel they run separately.
    await expect(nav.getByRole("link", { name: /Travel/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Three-level category bookmark")).toBeVisible();
    await shot(page, "import-3-library");
  });

  await test.step("running the same file again adds nothing new (IMP-2)", async () => {
    await page.goto("/import");
    await page.getByLabel("Raindrop export file").setInputFiles(sample);
    await expect(dry).toContainText("19 found: 0 new, 19 already saved");
    await page.getByRole("button", { name: "Cancel" }).click();
  });

  await test.step("Undo this import (IMP-6)", async () => {
    const earlier = page.getByRole("region", { name: "Earlier imports" });
    await earlier.getByRole("button", { name: "Undo this import" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Undo import" }).click();
    await expect(earlier).toContainText("undone");
    await page.goto("/");
    await expect(nav.getByRole("link", { name: /Travel/ })).toHaveCount(0);
    await expect(page.getByText("Three-level category bookmark")).toHaveCount(0);
  });
});
