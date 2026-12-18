import { resolve } from "node:path";
import { defineConfig } from "vite";

/**
 * Scripts the extension puts into web pages, each as one self-contained file:
 * the helper on Shoebox's connect page, and the Reddit reader (spec 3).
 * HELPER picks which one (see the build script).
 */
const helpers = {
  connect: {
    entry: "src/connect-helper.ts",
    name: "shoeboxConnectHelper",
    file: "connect-helper.js",
  },
  reddit: {
    entry: "src/reddit-capture.ts",
    name: "shoeboxRedditCapture",
    file: "reddit-capture.js",
  },
} as const;
const helper =
  helpers[(process.env.HELPER as keyof typeof helpers) ?? "connect"] ?? helpers.connect;

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "chrome120",
    lib: {
      entry: resolve(import.meta.dirname, helper.entry),
      formats: ["iife"],
      name: helper.name,
      fileName: () => helper.file,
    },
  },
});
