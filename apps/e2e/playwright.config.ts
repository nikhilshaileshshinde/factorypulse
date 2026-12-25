import { defineConfig } from "@playwright/test";

const CI = Boolean(process.env["CI"]);
// Not the development ports, so the tests can run while the dev servers are up.
const API = "http://127.0.0.1:3100";
const WEB = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "tests",
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // The tests share one plant, and one of them creates and acknowledges alerts.
  workers: 1,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB,
    // Browsers that are already there: Edge on Windows, Chrome on GitHub's runners. Nothing to download.
    channel: CI ? "chrome" : "msedge",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node ../e2e/startApi.ts",
      cwd: "../api",
      url: `${API}/health`,
      timeout: 60_000,
      env: { PORT: "3100", LOG_LEVEL: "warn", JWT_SECRET: "e2e-only-secret-e2e-only-secret-e2e" },
    },
    {
      // The production build, not the dev server: that is what users get.
      command: "npx vite build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort",
      cwd: "../web",
      url: WEB,
      timeout: 60_000,
      env: { API_URL: API },
    },
  ],
});
