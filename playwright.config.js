import { defineConfig } from "@playwright/test";
import process from "node:process";

const demoProjectId = "demo-vitals-and-vitality";
const appUrl = "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.e2e.js",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  outputDir: `${process.env.TEMP || process.env.TMP || "."}/vitals-and-vitality-playwright-results`,
  reporter: "list",
  use: {
    baseURL: appUrl,
    browserName: "chromium",
    viewport: { width: 1366, height: 768 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `firebase emulators:exec --project ${demoProjectId} --only auth,firestore "npm run dev -- --host 127.0.0.1 --port 4174 --strictPort"`,
    url: appUrl,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      VITE_USE_FIREBASE_EMULATORS: "true",
      VITE_FIREBASE_API_KEY: "demo-api-key",
      VITE_FIREBASE_AUTH_DOMAIN: `${demoProjectId}.firebaseapp.com`,
      VITE_FIREBASE_PROJECT_ID: demoProjectId,
      VITE_FIREBASE_STORAGE_BUCKET: `${demoProjectId}.appspot.com`,
      VITE_FIREBASE_MESSAGING_SENDER_ID: "123456789",
      VITE_FIREBASE_APP_ID: "1:123456789:web:e2e",
      VITE_GOOGLE_FIT_CLIENT_ID: "",
      VITE_GOOGLE_HEALTH_FUNCTION_URL: "",
    },
  },
});
