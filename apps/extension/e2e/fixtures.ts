import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, test as base, type BrowserContext, type Worker } from "@playwright/test";
import { startFakeShoebox } from "./fake-shoebox";

export const PORT = 4310;
export const ADDRESS = `http://127.0.0.1:${PORT}`;

/**
 * The built extension, loaded into a fresh Chromium. The test copy may talk
 * to the stand-in Shoebox on 127.0.0.1 without asking, because a test can't
 * press "Allow" on Chromium's permission prompt. For the same reason it has
 * access to all sites, which is what turns auto-fill on (spec 2.2).
 */
function testCopy(): string {
  const dir = mkdtempSync(join(tmpdir(), "shoebox-extension-"));
  cpSync(join(import.meta.dirname, "..", "dist"), dir, { recursive: true });
  const manifestPath = join(dir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.host_permissions.push("http://127.0.0.1/*", "https://*/*", "http://*/*");
  writeFileSync(manifestPath, JSON.stringify(manifest));
  return dir;
}

type Fixtures = {
  shoebox: ReturnType<typeof startFakeShoebox>;
  context: BrowserContext;
  background: Worker;
  extensionId: string;
};

export const test = base.extend<Fixtures>({
  shoebox: async ({}, use) => {
    const shoebox = startFakeShoebox(PORT);
    await use(shoebox);
    await shoebox.close();
  },
  context: async ({ shoebox }, use) => {
    void shoebox;
    const extension = testCopy();
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    await use(context);
    await context.close();
  },
  background: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await use(worker);
  },
  extensionId: async ({ background }, use) => {
    await use(new URL(background.url()).host);
  },
});

export { expect } from "@playwright/test";
