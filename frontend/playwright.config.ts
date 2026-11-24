import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

function resolveLocalChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const cacheDir = path.join(os.homedir(), "Library/Caches/ms-playwright");
  const candidates = [
    path.join(cacheDir, "chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    path.join(cacheDir, "chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    path.join(cacheDir, "chromium-1194/chrome-mac/Chromium.app/Contents/MacOS/Chromium"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

const executablePath = resolveLocalChromiumExecutable();

export default defineConfig({
  testDir: "./e2e",
  timeout: 180_000,
  expect: {
    timeout: 10_000
  },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "../test-artifacts/playwright-results.json" }]],
  webServer: {
    command: "node ../scripts/v12b_local_server.mjs",
    url: "http://127.0.0.1:4187/api/public/summary",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000
  },
  use: {
    baseURL: process.env.V12B_BASE_URL || "http://127.0.0.1:4187",
    trace: "off",
    screenshot: "off",
    video: "off",
    launchOptions: executablePath ? { executablePath } : undefined
  },
  projects: [
    {
      name: "chromium-desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 }
      }
    }
  ]
});
