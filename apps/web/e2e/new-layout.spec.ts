import { expect, test, type Page } from "@playwright/test";
import { AFTER_SERVER, slowServer } from "./support/instant";
import { expectNoOverlaps, WIDTHS } from "./support/layout";
import { waitForAnimations } from "./support/settled";

// Every state of the "+ New" box, at every screen width, in light and dark:
// nothing may overlap, stick out of the box or be cut off by the screen.
// Set SHOTS=<folder> to also keep a screenshot of each state.

test.skip(({ isMobile }) => isMobile, "Sizes are set by each test");

async function look(page: Page, area: ReturnType<Page["getByRole"]>, name: string) {
  await waitForAnimations(page);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  await expectNoOverlaps(area);
}

for (const size of WIDTHS) {
  for (const scheme of ["light", "dark"] as const) {
    // A library with as many categories as the owner's (the "big-" scope).
    test(`"+ New" box: every state fits, ${size.name}, ${scheme}`, async ({ page }, info) => {
      test.setTimeout(90_000);
      const url = "http://localhost:3100";
      await page
        .context()
        .addCookies([{ name: "shoebox-test", value: `big-${info.testId}-${info.retry}`, url }]);
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      const tag = `${size.width}-${scheme}`;
      const sidebar = page.getByRole("navigation", { name: "Main" }).getByRole("button", {
        name: "New",
      });
      const openNew = async () => {
        const fab = page.getByRole("button", { name: "New: save a link or write a note" });
        await sidebar.or(fab).filter({ visible: true }).first().click();
        return page.getByRole("dialog", { name: "New" });
      };

      let dialog = await openNew();
      await look(page, dialog, `${tag}-1-empty`);

      await dialog
        .getByRole("textbox", { name: "Link or note" })
        .fill("https://example.com/a-rather-long-link/that-goes-on/for-a-while?with=details");
      await dialog.getByRole("button", { name: "Choose" }).click();
      const picker = page.getByRole("dialog").last();
      const search = picker.getByPlaceholder("Search or create a category");
      for (const name of ["Travel plans", "Woodworking projects", "Deeper cooking note 2"]) {
        await search.fill(name);
        await picker
          .getByRole("list", { name: "Matching categories" })
          .getByRole("button")
          .first()
          .click();
      }
      await search.fill("");
      await look(page, picker, `${tag}-2-picker`);
      await picker.getByRole("button", { name: "Done" }).click();
      await dialog.getByRole("textbox", { name: "Note", exact: true }).fill("Try it at 70%");
      await look(page, dialog, `${tag}-3-filled`);

      await slowServer(page);
      await dialog.getByRole("button", { name: "Save" }).click();
      await look(page, dialog, `${tag}-4-saving`);
      await expect(dialog.getByText("Saved to library")).toBeVisible(AFTER_SERVER);
      await expect(dialog.getByRole("button", { name: /suggested/ }).first()).toBeVisible();
      await look(page, dialog, `${tag}-5-saved`);
      await dialog.getByRole("button", { name: "More" }).click();
      await look(page, page.getByRole("menu"), `${tag}-6-more-menu`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toBeHidden();
      await dialog.getByRole("button", { name: "Done" }).click();
      await expect(dialog).toBeHidden();

      await slowServer(page, { fail: true });
      dialog = await openNew();
      await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/f");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog.getByRole("alert")).toBeVisible(AFTER_SERVER);
      await look(page, dialog, `${tag}-7-failed`);
    });
  }
}
