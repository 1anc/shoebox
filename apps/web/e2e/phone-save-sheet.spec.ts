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
