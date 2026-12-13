import { defineConfig } from '@playwright/test'
import { PORT, URL } from './browser-tests/helpers.mjs'

// The browser tests (CODING_STANDARDS.md T1, ADR 0011): the whole app on the Vite dev server, in the
// system Edge, so nothing downloads a browser. `npm run test:browser` runs them.
export default defineConfig({
  testDir: 'browser-tests',
  testMatch: '*.spec.mjs',
  // Every test in parallel. Four workers locally: Playwright's default (half the cores) starts so many
  // browsers on a big machine that it slows the whole computer and tests fail under the load. CI keeps the default.
  fullyParallel: true,
  workers: process.env.CI ? undefined : 4,
  forbidOnly: !!process.env.CI,
  // The report CI uploads on a failure; locally the list says enough.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { channel: 'msedge', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: URL,
    // A dev server already running on the port (drive-app's, or `npm run dev --port`) is used as it is.
    reuseExistingServer: !process.env.CI,
  },
})
