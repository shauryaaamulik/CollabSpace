import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Browser tests in e2e/ are run by Playwright, not Vitest.
  test: { include: ["src/**/*.test.ts"] },
});
