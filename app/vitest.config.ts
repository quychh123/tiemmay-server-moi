import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/render/**"],
    testTimeout: 15_000,
  },
});
