import { expect, test, type Locator, type Page } from "@playwright/test";

// Select many's bar at the screen sizes the owner uses (spec 4.5): nothing on
// it may overlap, be cut off, or sit under the Undo notice or the tab bar.
// The screens are short on purpose, so the list is longer than the screen
// and the bar has reached the bottom: where things meet.

const SIZES = [
  { name: "narrow phone", width: 360, height: 560 },
  { name: "phone", width: 412, height: 600 },
  { name: "small tablet", width: 768, height: 600 },
  { name: "unfolded foldable", width: 884, height: 640 },
  { name: "half-width window", width: 960, height: 560 },
  { name: "full desktop", width: 1440, height: 560 },
] as const;

type Box = { x: number; y: number; width: number; height: number };

const meet = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

async function box(l: Locator, what: string): Promise<Box> {
  const b = await l.boundingBox();
  expect(b, `${what} is on screen`).not.toBeNull();
  return b!;
}

/** Every visible control on the bar is whole, on screen, and apart from the others. */
async function checkBar(page: Page, size: { width: number; height: number }, state: string) {
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  const barBox = await box(bar, `${state}: the bar`);
  expect(barBox.x, `${state}: bar inside the screen`).toBeGreaterThanOrEqual(0);
  expect(barBox.x + barBox.width).toBeLessThanOrEqual(size.width);
  expect(barBox.y + barBox.height, `${state}: bar not below the screen`).toBeLessThanOrEqual(
    size.height,
  );
  const controls = await bar.getByRole("button").all();
  const boxes: { name: string; b: Box }[] = [];
  for (const c of controls) {
    if (!(await c.isVisible())) continue;
    const name = (await c.getAttribute("aria-label")) ?? (await c.innerText());
    const b = await box(c, name);
    expect(b.x, `${state}: ${name} not cut off`).toBeGreaterThanOrEqual(barBox.x);
    expect(b.x + b.width, `${state}: ${name} not cut off`).toBeLessThanOrEqual(
      barBox.x + barBox.width + 0.5,
    );
    // The phone layout, also on an unfolded foldable, has targets for a thumb.
    if (size.width < 1024) {
      expect(b.height, `${state}: ${name} is tall enough to tap`).toBeGreaterThanOrEqual(48);
      expect(b.width, `${state}: ${name} is wide enough to tap`).toBeGreaterThanOrEqual(48);
    }
    // Text inside a control fits it (no clipped label).
    const clipped = await c.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped, `${state}: ${name}'s label fits`).toBe(false);
    for (const o of boxes) expect(meet(b, o.b), `${state}: ${name} overlaps ${o.name}`).toBe(false);
    boxes.push({ name, b });
  }
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  if (await tabs.isVisible())
    expect(meet(barBox, await box(tabs, "tab bar")), `${state}: bar over the tab bar`).toBe(false);
  return barBox;
}

for (const scheme of ["light", "dark"] as const) {
  for (const size of SIZES) {
    test(`Select many's bar has room for everything: ${size.name}, ${scheme}`, async ({
      page,
      context,
    }, info) => {
      test.skip(info.project.name !== "desktop", "Sets its own screen sizes.");
      await context.addCookies([
        {
          name: "shoebox-test",
          value: `${info.testId}-${info.retry}`,
          url: "http://localhost:3100",
        },
      ]);
      await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(size);
      await page.goto("/");
      const list = page.getByRole("list", { name: "Bookmarks" });
      const row = (t: RegExp) => list.getByRole("button", { name: t });
      await page.getByRole("button", { name: "More for the Library" }).click();
      await page.getByRole("menuitem", { name: "Select many" }).click();
      await checkBar(page, size, "nothing selected");
      await row(/hip mobility/).click();
      await checkBar(page, size, "one selected");
      await row(/Quiet cafés/).click();
      await row(/Sleep spindles/).click();
      await checkBar(page, size, "three selected");

      // Scrolled to the end, the last bookmark is wholly above the bar.
      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
        document.querySelector("main")?.scrollTo(0, 1e6);
      });
      await page.waitForTimeout(200);
      const last = await box(list.getByRole("listitem").last(), "the last bookmark");
      const barNow = await box(
        page.getByRole("toolbar", { name: "Selected bookmarks" }),
        "the bar",
      );
      expect(last.y + last.height, "the last bookmark ends above the bar").toBeLessThanOrEqual(
        barNow.y + 0.5,
      );

      // The picker fits on screen.
      const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
      await bar.getByRole("button", { name: "Add to category" }).click();
      const dialog = page.getByRole("dialog", { name: "Add to category" });
      const d = await box(dialog, "the picker");
      expect(d.y).toBeGreaterThanOrEqual(0);
      expect(d.y + d.height, "the picker fits the screen").toBeLessThanOrEqual(size.height);
      await page.keyboard.press("Escape");

      // The Undo notice never covers the bar.
      await bar.getByRole("button", { name: "Favorite", exact: true }).click();
      const notice = page.getByRole("status").and(page.locator("[aria-live]"));
      await expect(notice).toContainText("Added 3 bookmarks to Favorites");
      await page.waitForTimeout(300);
      const barBox = await checkBar(page, size, "Undo showing");
      const n = await box(notice.locator("div").first(), "the Undo notice");
      expect(meet(n, barBox), "the Undo notice covers the bar").toBe(false);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.x + n.width).toBeLessThanOrEqual(size.width);

      // ⋯ opens on screen, over the Undo notice: both items can be tapped.
      await bar.getByRole("button", { name: "More for the selected bookmarks" }).click();
      await page.waitForTimeout(300);
      await expect(notice).toBeVisible();
      for (const name of ["Add tag", "Move to Trash"]) {
        const item = page.getByRole("menuitem", { name });
        const b = await box(item, name);
        expect(b.y, `${name} on screen`).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, `${name} on screen`).toBeLessThanOrEqual(size.width);
        if (size.width < 1024)
          expect(b.height, `${name} is tall enough`).toBeGreaterThanOrEqual(48);
        const covered = await item.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [0.1, 0.5, 0.9].some(
            (f) =>
              !el.contains(document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2)),
          );
        });
        expect(covered, `${name} isn't covered`).toBe(false);
      }
      await page.keyboard.press("Escape");

      // A very long count still leaves every button whole and on the bar.
      await bar.getByText("3 selected").evaluate((el) => (el.textContent = "1000 selected"));
      const long = await checkBar(page, size, "1000 selected");
      expect(long.height, "still one row").toBe(barBox.height);
    });
  }
}
