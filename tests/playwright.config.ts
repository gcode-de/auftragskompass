import { defineConfig, devices } from '@playwright/test';
// AK_E2E_PORT lets a second checkout run its e2e suite while the first one is
// busy on the default port; nothing else changes.
const e2ePort = process.env.AK_E2E_PORT ?? '14873';
const e2eOrigin = `http://127.0.0.1:${e2ePort}`;
export default defineConfig({
  testDir: './e2e',
  // CI-FLAKE-02: one database server for the run, started before any browser.
  globalSetup: './e2e/global-setup.ts',
  outputDir: './test-results',
  reporter: 'list',
  // CI-FLAKE-01: the long sign-in scenarios run in parallel on a shared CI
  // runner, where a screen now and then needs more than Playwright's default
  // 5 s to appear. A passing step waits only as long as it needs; a broken
  // one still fails, 10 s later. No retries: they would hide real failures.
  expect: { timeout: 15_000 },
  // DESIGN-94 (UX-Review Nr. 46): the operator's locale and timezone so the
  // administration and its look screenshots show German dates and times.
  use: {
    baseURL: e2eOrigin,
    trace: 'retain-on-failure',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @auftragskompass/widget build && pnpm --filter @auftragskompass/availability-widget build && pnpm --filter @auftragskompass/admin build && pnpm --filter @auftragskompass/admin preview --host 127.0.0.1 --port ${e2ePort} --strictPort`,
    url: e2eOrigin,
    reuseExistingServer: false,
  },
});
