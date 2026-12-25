import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  // lib/app-updates.ts import "@/lib/_core/..." nên test cần cùng alias
  // với tsconfig (port từ cây legacy 07/12).
  resolve: {
    alias: {
      "@": root,
      "@shared": `${root}shared`,
      "react-native-svg": `${root}tests/mock-react-native-svg.ts`,
    },
  },
  test: {
    exclude: ["**/node_modules/**", "**/render/**"],
    testTimeout: 15_000,
  },
});
