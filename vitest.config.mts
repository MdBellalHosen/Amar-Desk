import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Only a marker for the bundler. In a test there is no browser bundle to protect.
      "server-only": fileURLToPath(new URL("./tests/support/empty.mts", import.meta.url)),
    },
  },
  test: { include: ["tests/{unit,security}/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 30_000 },
});
