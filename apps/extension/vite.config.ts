import { resolve } from "node:path";
import { defineConfig } from "vite";

/**
 * Builds the extension into dist/, the folder Vivaldi loads: the popup and
 * the background. The connect-page helper is built on its own
 * (vite.helper.config.ts), because a helper on a web page can't load other files.
 */
export default defineConfig({
  base: "./",
  // The shared packages leave JSX for Next.js to compile (tsconfig "preserve"); here Vite does it.
  oxc: { jsx: { runtime: "automatic" } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "chrome120",
    rollupOptions: {
      // React libraries mark files "use client" for Next.js; it means nothing here.
      onwarn(warning, warn) {
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
      input: {
        popup: resolve(import.meta.dirname, "src/popup/popup.html"),
        background: resolve(import.meta.dirname, "src/background.ts"),
      },
      output: {
        // The manifest names background.js, so it keeps that name.
        entryFileNames: (chunk) =>
          chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js",
      },
    },
  },
});
