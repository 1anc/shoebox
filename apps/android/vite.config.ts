import { defineConfig } from "vite";

/**
 * Builds the app's own screens (the start and connect screen, and the save sheet) into dist/, which Capacitor bundles into the APK so they open offline.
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
      // The app's start screen, and the save sheet that opens over other apps.
      input: { main: "index.html", sheet: "sheet.html" },
      // React libraries mark files "use client" for Next.js; it means nothing here.
      onwarn(warning, warn) {
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
    },
  },
});
