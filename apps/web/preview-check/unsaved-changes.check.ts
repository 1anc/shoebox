import { join } from "node:path";
import { expect, test, type Page } from "./diagnostics";
import { readRows, resetTestUser, seedBookmarks, signInPath } from "./test-user";

/**
 * No change is lost, or made twice, when the server's answer doesn't come
 * (spec 1, Issue #168), with the real database keeping count (`sent_changes`).
 */

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("a change whose answer is lost or late is saved once", async ({ page }) => {
  test.slow();
  const owner = await resetTestUser();
  await seedBookmarks(owner, [
    {
      id: "00000000-0000-4000-8000-0000000c0001",
      title: "Check rye loaf",
      url: "https://example.com/check-rye",
      saved_at: "2026-12-14T10:00:00Z",
    },
  ]);
  await page.goto(await signInPath());
  const list = page.getByRole("list", { name: "Bookmarks" });
  const status = (text: string) => page.getByRole("status").filter({ hasText: text });
  const archived = async () => (await readRows(owner, "bookmarks"))[0]!.status === "archived";
  const rows = async () => (await readRows(owner, "sent_changes")).map((r) => r.status);
  const choose = async (item: string) => {
    await list.getByRole("button", { name: /Check rye/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };

  await test.step("saved, but the answer got lost: sent again, made once", async () => {
    let sent = 0;
    await page.route("**/api/changes", async (route) => {
      if (++sent > 1) return route.fallback();
      await route.fetch();
      await new Promise(() => {});
    });
    await choose("Archive");
    await expect(status("Archived")).toBeVisible();
    await expect.poll(() => sent, { timeout: 15_000 }).toBe(2);
    await expect(list.getByRole("button", { name: /Check rye/ })).toHaveCount(0);
    expect(await archived()).toBe(true);
    expect(await rows()).toEqual(["done"]);
    await page.unroute("**/api/changes");
  });

  await test.step("no connection: says so, then saves by itself", async () => {
    await page.context().setOffline(true);
    await status("Archived").getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("button", { name: /Check rye/ })).toBeVisible();
    await expect(status("Not saved yet. Trying again…")).toBeVisible({ timeout: 15_000 });
    await shot(page, "not-saved-yet");
    expect(await archived()).toBe(true);
    await page.context().setOffline(false);
    await expect(status("Everything is saved")).toBeVisible({ timeout: 15_000 });
    expect(await archived()).toBe(false);
    expect(await rows()).toEqual(["done", "done"]);
  });
});
