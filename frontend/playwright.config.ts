import { defineConfig } from "@playwright/test";

// Runs against a live app (backend serving the exported frontend).
// Start one with `docker compose up` or see .github/workflows/ci.yml.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:8080", trace: "retain-on-failure", viewport: { width: 1280, height: 800 } },
});
