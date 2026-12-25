import { expect, test, type Locator, type Page } from "@playwright/test";
import { waitForAnimations } from "./support/settled";

// "Browse all" with about as many categories as a real library (Issue 135):
// the box always fits the window, the list scrolls inside it, and the search
// box, × and Done stay in view. Set SHOTS=<folder> to keep a screenshot of each state.

test.skip(({ isMobile }) => isMobile, "Sizes are set by each test");

const SIZES = [
  { name: "narrow phone", width: 360, height: 740 },
  { name: "phone on its side", width: 740, height: 360 },
  { name: "unfolded foldable", width: 840, height: 700 },
  { name: "half-width window", width: 960, height: 600 },
  { name: "short window", width: 1280, height: 480 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

/** Opens the picker from a bookmark's Details tab, in a library with ~170 categories. */
async function openPicker(page: Page, scope: string) {
  await page
    .context()
    .addCookies([{ name: "shoebox-test", value: `big-${scope}`, url: "http://localhost:3100" }]);
  await page.goto("/?open=homelab&view=details");
  await page.getByRole("button", { name: "Change", exact: true }).click();
  return page.getByRole("dialog", { name: "Categories" });
}

for (const size of SIZES) {
  for (const scheme of ["light", "dark"] as const) {
    test(`Browse all fits, ${size.name}, ${scheme}`, async ({ page }, info) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: scheme });
      const dialog = await openPicker(page, `${info.testId}-${info.retry}`);
      const list = dialog.getByRole("list", { name: "All categories" });

      const look = async (state: string) => {
        await waitForAnimations(page);
        if (process.env.SHOTS)
          await page.screenshot({
            path: `${process.env.SHOTS}/${size.width}x${size.height}-${scheme}-${state}.png`,
          });
        for (const part of [
          dialog,
          dialog.getByRole("textbox"),
          dialog.getByRole("button", { name: "Close" }),
          dialog.getByRole("button", { name: "Done" }),
        ])
          await expect(part, state).toBeInViewport({ ratio: 1 });
        // The list sits between the search box and Done, with room for at least two rows.
        const list = (await dialog.locator("[data-slot=category-picker-list]").boundingBox())!;
        const above = (await dialog.getByRole("textbox").boundingBox())!;
        const below = (await dialog.getByRole("button", { name: "Done" }).boundingBox())!;
        expect(list.y, state).toBeGreaterThanOrEqual(above.y + above.height);
        expect(list.y + list.height, state).toBeLessThanOrEqual(below.y);
        if (state !== "1-short-list") expect(list.height, state).toBeGreaterThan(72);
        // A handful of chips needs no scrollbar.
        if (state === "1-short-list")
          expect(
            await dialog
              .locator("[data-slot=category-picker-list]")
              .evaluate((el) => el.scrollHeight - el.clientHeight),
          ).toBe(0);
        // Only the list scrolls, never the box around it, and nothing sticks out sideways.
        expect(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight), state).toBe(0);
        expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth), state).toBe(0);
      };

      await look("1-short-list");
      await dialog.getByRole("button", { name: "Browse all" }).click();
      await look("2-browse");
      for (const name of ["Homelab", "Cooking and baking at home", "Homelab idea 1"])
        await list.getByRole("button", { name: `Expand ${name}`, exact: true }).click();
      await look("3-open-branches");

      // The end of the list can be reached, and is really on show there.
      const last = list.getByRole("listitem").last().getByRole("button").last();
      await last.scrollIntoViewIfNeeded();
      await last.click();
      await expect(last).toHaveAttribute("aria-pressed", "true");
      await look("4-end-of-list");

      await dialog.getByRole("textbox").fill("idea");
      await expect(list.getByRole("listitem").first()).toBeInViewport();
      await look("5-search");
      await dialog.getByRole("button", { name: "inside…" }).click();
      await expect(dialog.getByRole("button", { name: "Top level" })).toBeInViewport();
      await look("6-inside");
      await dialog.getByRole("textbox").fill("zzz");
      await look("7-no-match");
    });
  }
}

test("rows line up, with and without subcategories, at every depth", async ({ page }, info) => {
  const dialog = await openPicker(page, `${info.testId}-${info.retry}`);
  await dialog.getByRole("button", { name: "Browse all" }).click();
  const list = dialog.getByRole("list", { name: "All categories" });
  await list.getByRole("button", { name: "Expand Homelab", exact: true }).click();
  await list.getByRole("button", { name: "Expand Homelab idea 1", exact: true }).click();
  await waitForAnimations(page);
  const left = async (name: string) =>
    (await list.getByRole("button", { name, exact: true }).boundingBox())!.x;
  // "Travel" has no subcategories; "Travel plans" has some.
  const none = await left("Travel");
  expect(await left("Travel plans")).toBeCloseTo(none, 0);
  const step = (await left("Homelab idea 1")) - none;
  expect(step).toBeGreaterThan(8);
  expect((await left("Deeper homelab note 1")) - none).toBeCloseTo(2 * step, 0);
});

test("in a search, the arrows open and close branches, and clearing brings back the ones open before", async ({
  page,
}, info) => {
  const dialog = await openPicker(page, `${info.testId}-${info.retry}`);
  await dialog.getByRole("button", { name: "Browse all" }).click();
  const list = dialog.getByRole("list", { name: "All categories" });
  const row = (name: string) => list.getByRole("button", { name, exact: true });
  await row("Expand Kids").click();

  // "Climbing" matches inside too, so it starts open; "Travel plans" matches only itself.
  await dialog.getByRole("textbox").fill("climbing");
  await row("Collapse Climbing").click();
  await expect(row("Climbing idea 1")).toBeHidden();
  await row("Expand Climbing").click();
  await expect(row("Climbing idea 1")).toBeVisible();
  await dialog.getByRole("textbox").fill("travel plans");
  await row("Expand Travel plans").click();
  await expect(row("Travel idea 1")).toBeVisible();

  await dialog.getByRole("button", { name: "Clear search" }).click();
  await expect(row("Kids idea 1")).toBeVisible();
  await expect(row("Travel idea 1")).toBeHidden();
});

test("a ticked row stands out, and a new category is scrolled to", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  const dialog = await openPicker(page, `${info.testId}-${info.retry}`);
  await dialog.getByRole("button", { name: "Browse all" }).click();
  const list = dialog.getByRole("list", { name: "All categories" });
  const look = (name: string) =>
    list
      .getByRole("button", { name, exact: true })
      .getByText(name, { exact: true })
      .evaluate((el) => `${getComputedStyle(el).fontWeight} ${getComputedStyle(el).color}`);
  const before = await look("Climbing");
  await list.getByRole("button", { name: "Climbing", exact: true }).click();
  const [weight, color] = [before.split(" ")[0]!, before.slice(before.indexOf(" "))];
  const after = await look("Climbing");
  expect(Number(after.split(" ")[0])).toBeGreaterThan(Number(weight));
  expect(after).not.toContain(color);

  await dialog.getByRole("textbox").fill("Zebra stripes");
  await dialog.getByRole("button", { name: "Create “Zebra stripes”" }).click();
  await expect(list.getByRole("button", { name: "Zebra stripes", exact: true })).toBeInViewport({
    ratio: 1,
  });
  // Made inside a closed branch: that branch is in view, and says so.
  await dialog.getByRole("textbox").fill("Zebra crossings");
  await dialog.getByRole("button", { name: "inside…" }).click();
  await dialog.getByRole("button", { name: "Work", exact: true }).click();
  await dialog.getByRole("button", { name: /^Create “Zebra crossings”/ }).click();
  await expect(list.getByRole("button", { name: /^Work \(1\) ticked inside/ })).toBeInViewport({
    ratio: 1,
  });
});

test("Add to category, from a bookmark's menu, fits a short window too", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.context().addCookies([
    {
      name: "shoebox-test",
      value: `big-${info.testId}-${info.retry}`,
      url: "http://localhost:3100",
    },
  ]);
  await page.goto("/");
  await page.getByRole("button", { name: /^My homelab rack/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add to category…" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to category" });
  await dialog.getByRole("button", { name: "Browse all" }).click();
  await waitForAnimations(page);
  for (const part of [
    dialog,
    dialog.getByRole("textbox"),
    dialog.getByRole("button", { name: "Close" }),
    dialog.getByRole("button", { name: "Done" }),
  ])
    await expect(part).toBeInViewport({ ratio: 1 });
});

for (const size of SIZES)
  test(`Browse all from the "+ New" box fits, ${size.name}`, async ({ page }, info) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.context().addCookies([
      {
        name: "shoebox-test",
        value: `big-${info.testId}-${info.retry}`,
        url: "http://localhost:3100",
      },
    ]);
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: "New" })
      .or(page.getByRole("button", { name: "New: save a link or write a note" }))
      .filter({ visible: true })
      .first()
      .click();
    const box = page.getByRole("dialog", { name: "New" });
    const fits = async (area: Locator, parts: Locator[], state: string) => {
      await waitForAnimations(page);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/new-${size.width}x${size.height}-${state}.png`,
        });
      for (const part of [area, ...parts]) await expect(part, state).toBeInViewport({ ratio: 1 });
    };
    await box.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/a");
    await fits(box, [], "1-box");
    await box.getByRole("button", { name: "Choose" }).click();
    const picker = page.getByRole("dialog", { name: "Categories" });
    await picker.getByRole("button", { name: "Browse all" }).click();
    const list = picker.getByRole("list", { name: "All categories" });
    await list.getByRole("button", { name: "Expand Cooking and baking at home" }).click();
    await list.getByRole("button", { name: "Work", exact: true }).click();
    await fits(
      picker,
      [
        picker.getByRole("textbox"),
        picker.getByRole("button", { name: "Close" }),
        picker.getByRole("button", { name: "Done" }),
      ],
      "2-browse",
    );
    await picker.getByRole("button", { name: "Done" }).click();
    // Back in the box, with what was typed and picked still there.
    await expect(box.getByRole("textbox", { name: "Link or note" })).toHaveValue(
      "https://example.com/a",
    );
    await expect(box.getByRole("button", { name: "Remove Work" })).toBeVisible();
    // A short window scrolls the box; Save can always be reached.
    await box.getByRole("button", { name: "Save" }).scrollIntoViewIfNeeded();
    await fits(box, [box.getByRole("button", { name: "Save" })], "3-picked");
  });
