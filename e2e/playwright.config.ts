import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a deployed environment, in three browser
 * engines at two widths (performance design P6). They read:
 *
 *   VD_BASE_URL          the environment's address, with https://
 *   VD_ACCESS_PASSWORD   its access password
 *   VD_ENVIRONMENT       test or production
 *   VD_EXPECTED_VERSION  the Release that must be running (optional)
 */

const WIDTHS = [320, 1280] as const;
const ENGINES = [
  { name: "chromium", device: devices["Desktop Chrome"] },
  { name: "firefox", device: devices["Desktop Firefox"] },
  { name: "webkit", device: devices["Desktop Safari"] },
] as const;

export default defineConfig({
  testDir: "./tests",
  outputDir: "../test-results",
  fullyParallel: true,
  forbidOnly: true,
  retries: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "../playwright-report", open: "never" }],
  ],
  use: {
    baseURL: process.env.VD_BASE_URL,
    // No trace, ever. A trace records every request with its headers, and
    // the access cookie's value is the environment's access password. The
    // pipeline uploads the report of a failed run, and the repository is
    // public: until 2026-11-28 each failed run left the test environment's
    // password in a file anyone signed in to GitHub could download. A check
    // of the repository fails if this is anything but "off"
    // (scripts/src/repository-rules.ts), and the pipeline searches the
    // report for the password before it uploads it
    // (scripts/src/report-secret.ts). How to look into a failure without a
    // trace: docs/operations.md, "The end-to-end tests".
    trace: "off",
    // A picture of the page as a failed test left it. It holds no request
    // and no header, and a password field shows as dots. No video is made.
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: ENGINES.flatMap((engine) =>
    WIDTHS.map((width) => ({
      name: `${engine.name}-${width}`,
      use: { ...engine.device, viewport: { width, height: 720 } },
    })),
  ),
});
