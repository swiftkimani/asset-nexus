import { defineConfig, devices } from "@playwright/test"

// One SQLite file backs the whole app, so the suite runs serially: parallel workers would
// interleave writes against the same file and turn a real failure into a flaky one.
const PORT = Number(process.env.E2E_PORT || 3100)
const baseURL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "api", testDir: "./tests/api" },
    { name: "e2e", testDir: "./tests/e2e", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // CI builds in its own step so the artefact is cached and the failure is attributable;
    // locally one command is less to remember.
    command: process.env.CI
      ? `npm run start -- -p ${PORT}`
      : `npm run build && npm run start -- -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    stdout: "pipe",
    env: {
      NODE_ENV: "production",
      TURSO_DATABASE_URL: "file:./.e2e/test.db",
      SECRET_KEY: "e2e-secret-not-a-real-key",
      ACCESS_TOKEN_EXPIRE_MINUTES: "60",
      NEXT_PUBLIC_BASE_URL: baseURL,
    },
  },
})
