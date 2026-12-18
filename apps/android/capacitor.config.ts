import type { CapacitorConfig } from "@capacitor/cli";
import { LIVE_SITE, shoeboxSite } from "./site";

/**
 * The Android app (spec 2.1). Its own screens (start, connect, later the
 * save sheet) are bundled from src/ into dist/, so they open offline. The
 * library itself is the Shoebox web app at SHOEBOX_SITE (live unless a test
 * build names a preview), opened in the same web view. Only Shoebox's own
 * addresses open inside the app; other links open in the browser.
 */
const config: CapacitorConfig = {
  appId: "app.shoebox",
  appName: "Shoebox",
  webDir: "dist",
  server: { allowNavigation: [...new Set([new URL(LIVE_SITE).host, new URL(shoeboxSite()).host])] },
};

export default config;
