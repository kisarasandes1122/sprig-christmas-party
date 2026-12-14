/**
 * End-to-end tests (Playwright), every test at three sizes: iPhone 13 (WebKit),
 * Pixel 7 (Chromium) and a desktop browser.
 *
 * Against the deployed site (the real acceptance run):
 *   $env:E2E_BASE_URL='https://your-site.netlify.app'; $env:E2E_ADMIN_PIN='…'; npm run e2e
 * Locally (builds, serves with the production headers, uses the local backend):
 *   npm run e2e
 *
 * The tests write real data (a walk-in, a beer pong schedule and results,
 * photos). Afterwards run `npm run reset:event` to go back to a clean state.
 */
import { defineConfig, devices } from '@playwright/test'

const remote = process.env.E2E_BASE_URL
const LOCAL_BACKEND = 'http://127.0.0.1:54321'

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // One shared backend (one tournament, one photo wall): run everything in order.
  workers: 1,
  fullyParallel: false,
  retries: remote ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: remote ?? 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'iphone-13', use: { ...devices['iPhone 13'] } },
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: remote
    ? undefined
    : [
        {
          command: 'npm run local:backend',
          url: `${LOCAL_BACKEND}/rest/v1/teams?select=id`,
          reuseExistingServer: true,
          timeout: 180_000,
        },
        {
          // A production build with the production security headers (vite preview).
          command: 'npm run build && npx vite preview --port 4173 --strictPort',
          url: 'http://localhost:4173',
          reuseExistingServer: true,
          timeout: 240_000,
          env: { VITE_SUPABASE_URL: LOCAL_BACKEND, VITE_SUPABASE_ANON_KEY: 'local' },
        },
      ],
})
