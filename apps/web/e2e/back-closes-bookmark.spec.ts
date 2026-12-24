import { expect, test, type Page } from "@playwright/test";

// Issue #64: on the phone an open bookmark covers the list, so the phone's
// Back button must close it, not leave the app. Since 2026-12-23 (the owner)
// Back closes it on a wide screen too, instead of leaving the Library.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test.describe("Back on an open bookmark", () => {
  test("Back closes the bookmark and shows the list, without leaving the page", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
      true,
    );
    await expect(page).toHaveURL("/");
  });

  test("the app asks the page first: shoeboxBack() closes the bookmark", async ({ page }) => {
    await page.goto("/");
    const back = () =>
      page.evaluate(() => (window as unknown as { shoeboxBack?: () => boolean }).shoeboxBack?.());
    // Nothing open: the app does its own Back (leaves the app).
    await expect.poll(back).toBe(false);
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    expect(await back()).toBe(true);
    await expect(panel).toHaveCount(0);
  });

  test("× closes it too, and Back afterwards doesn't reopen it", async ({ page }) => {
    await page.goto("/inbox");
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    // × took the bookmark's own step off the history, so Back goes where it
    // would have gone before the bookmark was opened.
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
    await expect(panel).toHaveCount(0);
  });

  test("Back closes the bookmark once, even after opening another, and keeps the filters", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the list");
    await page.goto("/inbox");
    await page.goto("/?notes=1");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    // Opening another bookmark adds no Back step of its own.
    await page.getByRole("button", { name: /Gift ideas/ }).click();
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/notes=1/);
    await expect(page.getByRole("button", { name: /Gift ideas/ })).toBeVisible();
  });

  test("filters changed while a bookmark is open stay after Back closes it", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the filters");
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    await page
      .getByRole("button", { name: /^Has notes/ })
      .first()
      .click();
    await expect(page).toHaveURL(/notes=1/);
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/notes=1/);
    await expect(page).not.toHaveURL(/open=/);
  });

  test("× after changing a filter keeps the filter, and Back then leaves", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the filters");
    await page.goto("/inbox");
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await page
      .getByRole("button", { name: /^Has notes/ })
      .first()
      .click();
    await expect(page).toHaveURL(/notes=1/);
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/notes=1/);
    await expect(page).not.toHaveURL(/open=/);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("after changing one bookmark's categories and opening another, Back closes it with its picker, and the address stays right", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the list");
    await page
      .context()
      .addCookies([
        { name: "shoebox-test", value: `back-picker-${Date.now()}`, url: "http://localhost:3100" },
      ]);
    await page.goto("/inbox");
    await page.goto("/");
    const panel = page.getByRole("region", { name: "Bookmark" });
    const picker = page.getByRole("dialog", { name: "Categories" });
    // Change the first bookmark's categories.
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Change" }).click();
    await picker.getByPlaceholder("Search or create a category").fill("Travel");
    await picker.getByRole("button", { name: "Travel" }).click();
    await picker.getByRole("button", { name: "Done" }).click();
    await expect(picker).toHaveCount(0);
    // Open another bookmark and its picker.
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await expect(page).toHaveURL(/open=homelab/);
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Change" }).click();
    await expect(picker).toBeVisible();
    // Back closes the bookmark, and its picker with it.
    await page.goBack();
    await expect(picker).toHaveCount(0);
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  /** Opens the sourdough bookmark in the Library, with the Inbox as the page before it. */
  async function openFromInbox(page: Page) {
    await page
      .context()
      .addCookies([
        { name: "shoebox-test", value: `back-${Math.random()}`, url: "http://localhost:3100" },
      ]);
    await page.goto("/inbox");
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(/open=levain/);
    return panel;
  }
  /** Holds back every list the server sends for `ms`. */
  async function slowLists(page: Page, ms: number) {
    await page.route(/_rsc=/, async (route) => {
      await new Promise((r) => setTimeout(r, ms));
      await route.continue().catch(() => {});
    });
  }
  const rows = (page: Page) => page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem");

  test("a category change, then ×, leaves no extra Back step", async ({ page }) => {
    const panel = await openFromInbox(page);
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Change" }).click();
    const picker = page.getByRole("dialog", { name: "Categories" });
    await picker.getByPlaceholder("Search or create a category").fill("Travel");
    await picker.getByRole("button", { name: "Travel" }).click();
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await picker.getByRole("button", { name: "Done" }).click();
    await saved;
    await expect(panel.getByText("Travel")).toBeVisible();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("closing while a change is still saving never shows the old value again", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "The star shows in the list on both; once is enough");
    const panel = await openFromInbox(page);
    await page
      .context()
      .addCookies([{ name: "shoebox-slow", value: "1500", url: "http://localhost:3100" }]);
    await slowLists(page, 700);
    const row = rows(page).filter({ hasText: "homelab rack" });
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await panel.getByRole("button", { name: "Favorite" }).click();
    const star = row.getByLabel("Favorite");
    await expect(star).toBeVisible();
    // Watches every frame for the star going away.
    await page.evaluate(() => {
      const w = window as unknown as { lost: number };
      w.lost = 0;
      const look = () => {
        const row = [...document.querySelectorAll("ul[aria-label=Bookmarks] li")].find((li) =>
          li.textContent?.includes("homelab rack"),
        );
        if (row && !row.querySelector("[aria-label=Favorite]")) w.lost++;
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(4000);
    expect(await page.evaluate(() => (window as unknown as { lost: number }).lost)).toBe(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("a search that hides the open bookmark takes its Back step away, and keeps the words", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the search box");
    const panel = await openFromInbox(page);
    const box = page.getByRole("textbox", { name: "Search the library" });
    await box.fill("homelab");
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/?q=homelab");
    await expect(box).toHaveValue("homelab");
    // Clearing the words brings the bookmark back, and one Back closes it.
    await box.fill("");
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL("/?open=levain");
    await box.fill("homelab");
    await expect(page).toHaveURL("/?q=homelab");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("a filter that hides the open bookmark stays on while the server is slow", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the filters");
    const panel = await openFromInbox(page);
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await expect(page).toHaveURL(/open=homelab/);
    await slowLists(page, 1000);
    await page
      .getByRole("button", { name: /^Has notes/ })
      .first()
      .click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/?notes=1");
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL("/?notes=1");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("opening and closing a bookmark while a filter is still loading keeps the filter", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "One size is enough: the address is the same");
    await page.goto("/");
    await slowLists(page, 1200);
    await page
      .getByRole("button", { name: /^Has notes/ })
      .first()
      .click();
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    await expect(page).toHaveURL("/?notes=1&open=levain");
    await page.unroute(/_rsc=/);
    await slowLists(page, 1200);
    await page.getByRole("button", { name: "Remove filter Has notes" }).first().click();
    await page.goBack();
    await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await expect(page.getByText("6 bookmarks")).toBeVisible();
  });

  test("Back after a filter change never shows or fetches the earlier list", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the filters");
    const panel = await openFromInbox(page);
    await page
      .getByRole("button", { name: /^Has notes/ })
      .first()
      .click();
    await expect(page).toHaveURL(/notes=1/);
    await expect(page.getByRole("button", { name: /homelab rack/ })).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
      const w = window as unknown as { flashed: boolean };
      w.flashed = false;
      new MutationObserver(() => {
        if (document.body.innerText.includes("homelab rack")) w.flashed = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    const asked: string[] = [];
    page.on("request", (r) => r.url().includes("_rsc=") && asked.push(r.url()));
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/?notes=1");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { flashed: boolean }).flashed)).toBe(
      false,
    );
    expect(asked).toEqual([]);
  });

  test("the Categories page opens over an open bookmark, and Back finds the bookmark again", async ({
    page,
    isMobile,
  }) => {
    const panel = await openFromInbox(page);
    const nav = isMobile
      ? page.getByRole("navigation", { name: "Tabs" })
      : page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Categories$/ }).click();
    await expect(page).toHaveURL("/categories");
    await expect(page.getByRole("heading", { name: "Categories", level: 1 })).toBeVisible();
    await page.goBack();
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL("/?open=levain");
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("the phone's Review and Library tabs work from an open bookmark", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Tabs are on the phone only");
    const panel = await openFromInbox(page);
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await tabs.getByRole("link", { name: /Review/ }).click();
    await expect(page).toHaveURL("/review");
    await page.goBack();
    await expect(panel).toBeVisible();
    // The tab of the list underneath closes the bookmark, like Back.
    await tabs.getByRole("link", { name: "Library" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("a tag tapped in the open bookmark filters the list without a Back step", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the tag opens its own list, with Back to the Library");
    const panel = await openFromInbox(page);
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Show everything tagged sourdough" }).click();
    await expect(page).toHaveURL(/tag=tag-sourdough/);
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/?tag=tag-sourdough");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("after a reload, one Back still closes the bookmark and the next one leaves", async ({
    page,
  }) => {
    const panel = await openFromInbox(page);
    await page.reload();
    await expect(panel).toBeVisible();
    await page.reload();
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("moving the open bookmark to Trash takes its Back step away", async ({ page }) => {
    const panel = await openFromInbox(page);
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("Forward after Back opens the bookmark again", async ({ page }) => {
    const panel = await openFromInbox(page);
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goForward();
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL("/?open=levain");
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("closing a bookmark and opening another right away keeps one Back step", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the list");
    const panel = await openFromInbox(page);
    await page.evaluate(() => {
      const button = (name: string) =>
        [...document.querySelectorAll("button")].find(
          (b) => b.getAttribute("aria-label") === name || b.textContent?.includes(name),
        )!;
      button("Close").click();
      button("homelab rack").click();
    });
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL("/?open=homelab");
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("Forward after × opens the bookmark again too", async ({ page }) => {
    const panel = await openFromInbox(page);
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goForward();
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("star at once, then × while everything is slow, leaves no extra Back step", async ({
    page,
  }) => {
    await page.context().addCookies([
      { name: "shoebox-test", value: `back-${Math.random()}`, url: "http://localhost:3100" },
      { name: "shoebox-slow", value: "400", url: "http://localhost:3100" },
    ]);
    await page.goto("/inbox");
    await page.goto("/");
    await page.route("**/*", async (route) => {
      if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 400));
      await route.fallback();
    });
    const panel = page.getByRole("region", { name: "Bookmark" });
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await panel.getByRole("button", { name: "Favorite" }).click();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("a slow sidebar link clicked twice still leaves Back to the bookmark", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "The sidebar is on wide screens only");
    const panel = await openFromInbox(page);
    await slowLists(page, 500);
    const review = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /Review/ });
    await review.click();
    await review.click();
    await expect(page).toHaveURL("/review");
    await page.goBack();
    await expect(page).toHaveURL("/?open=levain");
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("changing your mind in the sidebar before the page arrives adds no Back step", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "The sidebar is on wide screens only");
    const panel = await openFromInbox(page);
    await slowLists(page, 500);
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const other of [/Inbox/, /Categories$/]) {
      await nav.getByRole("link", { name: other }).first().click();
      await nav.getByRole("link", { name: /^Library/ }).click();
      await page.waitForTimeout(1200);
      await expect(page).toHaveURL("/?open=levain");
      await expect(panel).toBeVisible();
    }
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("on the phone, the Library tab wins over a tab that is still loading", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Tabs are on the phone only");
    // From the start, so the tabs aren't fetched ahead.
    await slowLists(page, 1500);
    const panel = await openFromInbox(page);
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await tabs.getByRole("link", { name: "Categories" }).click();
    await tabs.getByRole("link", { name: "Library" }).click();
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(2500);
    await expect(page).toHaveURL("/");
    await expect(rows(page).first()).toBeVisible();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("switching tabs right after a tag or the Library link keeps what was asked for", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone both close the bookmark");
    const panel = await openFromInbox(page);
    await slowLists(page, 600);
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Show everything tagged sourdough" }).click();
    await panel.getByRole("tab", { name: "Reader" }).click();
    await expect(page).toHaveURL(/tag=tag-sourdough.*view=reader/);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Library/ })
      .click();
    await panel.getByRole("tab", { name: /Details/ }).click();
    await expect(page).toHaveURL("/?open=levain&view=details");
    await expect(page.getByText("6 bookmarks")).toBeVisible();
  });

  test("Back while another page is still loading calls that page off", async ({
    page,
    isMobile,
  }) => {
    // From the start, so no page is fetched ahead.
    await slowLists(page, 1500);
    const nav = page.getByRole("navigation", { name: isMobile ? "Tabs" : "Main" });
    const panel = page.getByRole("region", { name: "Bookmark" });
    for (const other of [/Categories$/, /Review/]) {
      await openFromInbox(page);
      await nav.getByRole("link", { name: other }).click();
      await page.goBack();
      await expect(rows(page).first()).toBeVisible();
      await expect(panel).toHaveCount(0);
      await page.waitForTimeout(2000);
      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { name: "Library", level: 1 })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL("/inbox");
    }
  });

  /** Opens the one test bookmark whose site can be shown, and follows a link inside it. */
  async function followLinkInside(page: Page) {
    await page
      .context()
      .addCookies([
        { name: "shoebox-test", value: `back-${Math.random()}`, url: "http://localhost:3100" },
      ]);
    await page.route("https://www.nature.com/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: route.request().url().endsWith("/second")
          ? "<h1>The next page</h1>"
          : '<a href="https://www.nature.com/second">Next page</a>',
      }),
    );
    await page.goto("/inbox");
    await page.goto("/");
    await page.getByRole("button", { name: /nature\.com/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(page).toHaveURL("/?open=nature");
    const site = panel.frameLocator("iframe");
    await site.getByRole("link", { name: "Next page" }).click();
    await expect(site.getByRole("heading", { name: "The next page" })).toBeVisible();
    return panel;
  }

  test("× after a link inside the live page closes the bookmark for good", async ({ page }) => {
    const panel = await followLinkInside(page);
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    // The next bookmark gets its own address, and one Back closes it.
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await panel.getByRole("tab", { name: /Details/ }).click();
    await expect(page).toHaveURL(/open=(?!nature).*view=details/);
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("Archive after a link inside the live page leaves no extra Back step", async ({ page }) => {
    const panel = await followLinkInside(page);
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  test("a tag still filters the list after a link inside the live page", async ({ page }) => {
    const panel = await followLinkInside(page);
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Show everything tagged sourdough" }).click();
    await expect(page).toHaveURL(/tag=/);
  });

  test("× during a slow Back to another list leaves that list's bookmark alone", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the sidebar");
    const panel = await openFromInbox(page);
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: "Homelab" }).click();
    await expect(page).toHaveURL(/\/c\//);
    // A fresh page, so the Library has to be fetched again.
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    // Two are fetched one after the other, so this is about 2.5 seconds.
    await slowLists(page, 1200);
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL("/?open=levain");
    // Still the category on screen.
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("heading", { name: "Library", level: 1 })).toBeVisible();
    await expect(panel).toBeVisible();
    await expect(panel.getByText(/sourdough starter/).first()).toBeVisible();
    await expect(page).toHaveURL("/?open=levain");
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
  });

  test("a bookmark opened from a link is in the address from the first moment", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { seen: string[] };
      w.seen = [];
      const look = () => {
        if (location.search !== w.seen.at(-1)) w.seen.push(location.search);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto("/inbox");
    await page.goto("/?open=levain");
    const steps = () => page.evaluate(() => window.navigation.entries().length);
    await expect.poll(steps).toBe(3);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([
      "?open=levain",
    ]);
    await page.goBack();
    await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
    await expect(page).toHaveURL("/");
  });

  test("× in one list doesn't cost another list's bookmark its Forward", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "On the phone the open bookmark covers the sidebar");
    const panel = await openFromInbox(page);
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: "Homelab" }).click();
    await expect(page).toHaveURL(/\/c\//);
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    const steps = () => page.evaluate(() => window.navigation.entries().length);
    const before = await steps();
    await page.goBack();
    await expect(page).toHaveURL("/?open=levain");
    await expect(panel).toBeVisible();
    expect(await steps()).toBe(before);
    await page.goForward();
    await expect(page).toHaveURL(/\/c\//);
  });

  test("Undo right after Archive brings the open bookmark back without a blink", async ({
    page,
  }) => {
    const panel = await openFromInbox(page);
    await panel.getByRole("button", { name: "More" }).click();
    await page.evaluate(() => {
      const w = window as unknown as { shown: boolean[] };
      w.shown = [];
      const look = () => {
        const now = !!document.querySelector("section[aria-label=Bookmark]");
        if (now !== w.shown.at(-1)) w.shown.push(now);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(panel).toBeVisible();
    await page.waitForTimeout(1500);
    // Open, closed by Archive, open again: once each.
    expect(await page.evaluate(() => (window as unknown as { shown: boolean[] }).shown)).toEqual([
      true,
      false,
      true,
    ]);
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL("/inbox");
  });

  for (const tab of ["Page", "Reader"])
    test(`Back from the Inbox or a category finds the bookmark again, on ${tab}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, "The sidebar is on wide screens only");
      const nav = page.getByRole("navigation", { name: "Main" });
      // Neither list has the open bookmark in it.
      for (const [link, address] of [
        [/^Inbox/, /\/inbox$/],
        [/^Homelab/, /\/c\/homelab$/],
      ] as const) {
        const panel = await openFromInbox(page);
        await panel.getByRole("tab", { name: tab }).click();
        await nav.getByRole("link", { name: link }).first().click();
        await expect(page).toHaveURL(address);
        await expect(panel).toHaveCount(0);
        await page.goBack();
        await expect(panel).toBeVisible();
        await expect(panel.getByRole("tab", { name: tab })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        await expect(page).toHaveURL(/\/\?open=levain/);
        await page.goBack();
        await expect(panel).toHaveCount(0);
        await page.goBack();
        await expect(page).toHaveURL("/inbox");
      }
    });
});
