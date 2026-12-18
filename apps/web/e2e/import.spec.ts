import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Browser tests run without Supabase: the import screen reads the file and
// shows the dry run for real, and the server steps pretend to succeed. The
// real database steps are checked by supabase/tests/import.sql and by the
// preview check (preview-check/import.check.ts).

const sample = fileURLToPath(
  new URL("../../../tests/fixtures/raindrop/raindrop-sample.csv", import.meta.url),
);

test("a Raindrop export shows a dry run, then imports (spec 8.0, 8.1)", async ({ page }) => {
  await page.goto("/import");
  await expect(page.getByRole("heading", { name: "Import from Raindrop" })).toBeVisible();
  await page.getByLabel("Raindrop export file").setInputFiles(sample);

  const dry = page.getByRole("region", { name: "Dry run" });
  await expect(dry).toContainText("19 found: 18 new, 1 already saved");
  await expect(dry).toContainText("18 + 1 + 0 = 19, matching the 19 rows in the file");
  await expect(dry).toContainText("3 from Unsorted go to the Inbox");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await dry.getByRole("button", { name: "Import 19 rows" }).click();
  const done = page.getByRole("region", { name: "Import finished" });
  await expect(done).toContainText("18 new, 1 merged, 0 skipped, of 19 rows");
  await expect(done.getByRole("button", { name: "Undo this import" })).toBeVisible();
});

test("a file that isn't a Raindrop export is refused", async ({ page }) => {
  await page.goto("/import");
  await page.getByLabel("Raindrop export file").setInputFiles({
    name: "notes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,link\nx,https://example.com\n"),
  });
  await expect(page.getByText(/doesn.t look like a Raindrop export/)).toBeVisible();
});
