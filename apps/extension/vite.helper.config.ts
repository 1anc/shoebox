import { resolve } from "node:path";
import { defineConfig } from "vite";

/** The helper on Shoebox's connect page, as one self-contained file. */
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "chrome120",
    lib: {
      entry: resolve(import.meta.dirname, "src/connect-helper.ts"),
      formats: ["iife"],
      name: "shoeboxConnectHelper",
      fileName: () => "connect-helper.js",
    },
  },
});
