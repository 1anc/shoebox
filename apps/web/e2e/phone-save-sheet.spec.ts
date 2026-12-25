import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The phone's save sheet (spec 2.1, SAVE-12), as built for the Android app
// (`pnpm build`), with a stand-in for the phone side (SaveSheet.java).

const DIST = path.resolve(import.meta.dirname, "../../android/dist");
const ORIGIN = "https://sheet.test";
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
};

const names = ["Bread", "Travel", "Homelab", "Garden", "Money", "Music", "Films", "Bikes"];
const START = {
  kind: "link",
  title: "How to feed a starter",
  text: "https://crumbs.example/starter",
  subject: "How to feed a starter",
  connected: true,
  online: true,
  categories: names.map((name) => ({ id: name, name, parent_id: null, icon: "" })),
  suggested: ["Travel", "Homelab", "Garden", "Money", "Music", "Films"],
  habits: { sites: { "crumbs.example": { Bread: 3 } }, names: {} },
};

type Answer = { none: "unsent" | "failed" } | { categories: string[]; settled: boolean };

/** Opens the sheet; `answers` are Shoebox's, one for each time it's asked (the last repeats). */
async function openSheet(page: Page, start: object, answers: Answer[], delay = 800) {
  await page.route(`${ORIGIN}/**`, (route) => {
    const file = path.join(DIST, new URL(route.request().url()).pathname);
    return route.fulfill({
      body: readFileSync(file),
      contentType: TYPES[path.extname(file)] ?? "application/octet-stream",
    });
  });
  await page.addInitScript(
    ({ start, answers, delay }) => {
      const calls: string[] = [];
      let asked = 0;
      Object.assign(window, {
        calls,
        ShoeboxSheet: {
          start: () => JSON.stringify(start),
          lookup: () => "",
          waiting: () => "",
          update: (picks: string) => calls.push(picks),
          done: () => calls.push("done"),
          cancel: () => calls.push("cancel"),
          create: () => {},
          guesses: (id: string) => {
            const answer = answers[Math.min(asked++, answers.length - 1)];
            setTimeout(() => window.shoeboxGuessed!(id, JSON.stringify(answer)), delay);
          },
        },
      });
    },
    { start, answers, delay },
  );
  await page.goto(`${ORIGIN}/sheet.html`);
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
}

declare global {
  interface Window {
    calls: string[];
    shoeboxGuessed?: (id: string, answer: string) => void;
  }
}

const chips = (page: Page) =>
  page.locator("button[aria-pressed]").filter({ hasNotText: "Browse all" }).allTextContents();
const places = async (page: Page) => [
  await page.getByRole("button", { name: "Done" }).boundingBox(),
  await page.getByLabel("What caught your eye?").boundingBox(),
  await page.getByLabel("Search or create a category").boundingBox(),
];

test("the site's category shows at once, and later ones join without moving anything", async ({
  page,
}) => {
  await openSheet(page, START, [
    { none: "unsent" },
    { categories: ["Bread"], settled: false },
    { categories: ["Garden", "Bread"], settled: true },
  ]);
  expect(await chips(page)).toEqual(["Bread"]);
  const before = await places(page);
  await expect.poll(() => chips(page), { timeout: 15_000 }).toEqual(["Bread", "Garden"]);
  expect(await places(page)).toEqual(before);
});

test("the grey line says why there are no suggestions", async ({ page }) => {
  await openSheet(page, { ...START, habits: undefined }, [{ categories: [], settled: true }]);
  await expect(page.getByText("Looking for suggestions…")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const before = await places(page);
  await expect(page.getByText("No category fits this page")).toBeVisible();
  expect(await places(page)).toEqual(before);
});

test("offline, only the phone's own guesses show, or the line says so", async ({ page }) => {
  await openSheet(page, { ...START, online: false }, [{ none: "unsent" }]);
  expect(await chips(page)).toEqual(["Bread"]);
  await openSheet(page, { ...START, online: false, habits: undefined }, [{ none: "unsent" }]);
  await expect(page.getByText("No suggestions while offline")).toBeVisible();
});

test("a long name doesn't take the shorter suggestions after it along", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const long = "Everything about baking with wholemeal flour at home";
  const start = {
    ...START,
    habits: undefined,
    categories: [...START.categories, { id: long, name: long, parent_id: "Music", icon: "" }],
  };
  await openSheet(page, start, [
    { categories: ["Travel", "Homelab", "Garden", long], settled: false },
    // The one left out doesn't count towards the 4.
    { categories: ["Travel", "Homelab", "Garden", long, "Films"], settled: true },
  ]);
  const before = await places(page);
  await expect
    .poll(() => chips(page), { timeout: 15_000 })
    .toEqual(["Travel", "Homelab", "Garden", "Films"]);
  expect(await places(page)).toEqual(before);

  // Ticked from the search and unticked again: its chip stays under the finger.
  await page.getByLabel("Search or create a category").fill("wholemeal");
  await page.getByRole("button", { name: long }).last().click();
  await page.getByLabel("Search or create a category").fill("");
  const chip = page.locator(`[data-category="${long}"]`);
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  // Where the whole path has no room, the category's own name is what stays.
  const name = await chip.getByText(long, { exact: true }).boundingBox();
  expect(name!.x + name!.width).toBeLessThanOrEqual(360);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
});

test("ticking, searching and × work while suggestions are still coming", async ({ page }) => {
  await openSheet(page, START, [{ categories: ["Garden", "Films"], settled: true }], 1500);
  await page.getByRole("button", { name: "Bread" }).click();
  await page.getByLabel("Search or create a category").fill("mon");
  await page.getByRole("button", { name: "Money" }).click();
  await page.waitForTimeout(1600);
  await page.getByLabel("Search or create a category").fill("");
  await expect.poll(() => chips(page)).toEqual(["Bread", "Money", "Garden", "Films"]);
  expect(await page.locator('button[aria-pressed="true"]').allTextContents()).toEqual([
    "Bread",
    "Money",
  ]);

  await openSheet(page, START, [{ categories: [], settled: true }], 60_000);
  await page.getByRole("button", { name: "Cancel: don't save" }).click();
  expect(await page.evaluate(() => window.calls)).toContain("cancel");
});

test("a small library shows whole, and a broken copy doesn't break the sheet", async ({ page }) => {
  const small = { ...START, categories: START.categories.slice(0, 5), habits: { names: null } };
  await openSheet(page, small, [{ categories: ["Money"], settled: true }]);
  expect((await chips(page)).sort()).toEqual(["Bread", "Garden", "Homelab", "Money", "Travel"]);
  const broken = { sites: { "crumbs.example": null }, names: { Bread: "bread" } };
  await openSheet(page, { ...START, habits: broken }, [{ categories: [], settled: true }]);
  await expect(page.getByText("No category fits this page")).toBeVisible();
});

test("a note's line says note, and Done works while suggestions are still coming", async ({
  page,
}) => {
  const note = { ...START, kind: "note", title: "Buy flour", text: "Buy flour", subject: "" };
  await openSheet(page, note, [{ categories: [], settled: true }]);
  await expect(page.getByText("No category fits this note")).toBeVisible();

  await openSheet(page, note, [{ categories: [], settled: true }], 60_000);
  await expect(page.getByText("Looking for suggestions…")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  expect(await page.evaluate(() => window.calls)).toContain("done");
});
