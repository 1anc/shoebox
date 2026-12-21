import { resolve } from "node:path";
import { defineConfig } from "vite";

/**
 * The Reddit reader the app puts into its hidden browser (spec 3, capture
 * route 2), as one self-contained file next to the app's screens in dist/.
 * A script put into someone else's page can't load other files.
 */
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "chrome120",
    lib: {
      entry: resolve(import.meta.dirname, "src/reddit-capture.ts"),
      formats: ["iife"],
      name: "shoeboxRedditCapture",
      fileName: () => "reddit-capture.js",
    },
  },
});
