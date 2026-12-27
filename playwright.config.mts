import { defineConfig, devices } from "@playwright/test";
import { generateVAPIDKeys } from "web-push";

const APP = "http://localhost:3100";
const FAKE_SUPABASE = "http://127.0.0.1:54399";
const FAKE_SERVICES = "http://127.0.0.1:54398"; // the AI and the push services
const vapid = generateVAPIDKeys();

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
    { command: "node tests/support/fake-services.mts", url: `${FAKE_SERVICES}/test/asked` },
    {
      command: "npm run build && npm start -- --port 3100",
      url: `${APP}/login`,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
        SUPABASE_SECRET_KEY: "sb_secret_test",
        GROQ_API_KEY: "test-key",
        AI_BASE_URL: `${FAKE_SERVICES}/openai/v1`,
        AI_DAILY_REQUEST_LIMIT: "12",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
        VAPID_PRIVATE_KEY: vapid.privateKey,
        VAPID_SUBJECT: "mailto:owner@example.com",
        CRON_SECRET: "cron-secret-for-tests",
        NODE_OPTIONS: "--import ./tests/support/redirect-push.mjs",
      },
    },
  ],
});
