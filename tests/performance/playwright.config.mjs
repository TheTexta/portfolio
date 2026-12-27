import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

if (!existsSync(".next/BUILD_ID"))
  throw Error("Missing production build. Run npm run test:performance.");
for (const name of [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
])
  if (existsSync(name))
    throw Error(
      "Use npm run test:performance to isolate project environment files.",
    );

const baseURL = "http://127.0.0.1:3198";
export default defineConfig({
  testDir: ".",
  outputDir: "../../.tmp/performance-results",
  forbidOnly: true,
  workers: 1,
  timeout: 120_000,
  use: { baseURL, serviceWorkers: "block", reducedMotion: "no-preference" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1366, height: 600 } } },
    {
      name: "touch",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3198",
    cwd: process.cwd(),
    url: baseURL,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
});
