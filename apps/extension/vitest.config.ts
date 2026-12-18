import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // The toolbar mark reads tokens.css as text (src/lib/badge-colour.ts).
    css: { include: [/tokens\.css/] },
  },
});
