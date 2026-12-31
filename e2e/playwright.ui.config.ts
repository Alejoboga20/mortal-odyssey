import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

/*
 * The UI Foundation page only needs the frontend, so this runs without a backend, PostgreSQL or WebGL.
 */
const PORT = '5276';
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/ui',
  outputDir: 'test-results/ui',
  forbidOnly: !!process.env['CI'],
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    // The reference of the UI/UX Design Document.
    viewport: { width: 1920, height: 1080 },
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    // Its own mode, and so its own cache: other tests may run at the same time.
    command: 'pnpm exec vite --mode e2e-ui',
    cwd: path.join(import.meta.dirname, '../apps/web'),
    url: baseURL,
    env: { WEB_HOST: 'localhost', WEB_PORT: PORT },
  },
});
