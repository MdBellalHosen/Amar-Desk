import { defineConfig, devices } from "@playwright/test";

const APP = "http://localhost:3100";
const FAKE_SUPABASE = "http://127.0.0.1:54399";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // the tests share one fake Supabase
  reporter: "list",
  use: {
    baseURL: APP,
    trace: "retain-on-failure",
    // Optional: use a Chromium that is already on this machine.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [{ name: "iPhone size", use: { ...devices["iPhone 14"], browserName: "chromium" } }],
  webServer: [
    { command: "node tests/support/fake-supabase.mts", url: `${FAKE_SUPABASE}/auth/v1/settings` },
    {
      command: "npm run build && npm start -- --port 3100",
      url: `${APP}/login`,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      },
    },
  ],
});
