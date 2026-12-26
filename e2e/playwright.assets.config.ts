import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

/*
 * The Asset Studio only needs the frontend, so this runs without a backend or PostgreSQL.
 * Renders on the CPU, like the graphics project.
 */
const PORT = '5274';
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/assets',
  outputDir: 'test-results/assets',
  forbidOnly: !!process.env['CI'],
  // Software rendering already uses every core.
  workers: 2,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    // Its own mode, and so its own cache: other tests may run at the same time.
    command: 'pnpm exec vite --mode e2e-assets',
    cwd: path.join(import.meta.dirname, '../apps/web'),
    url: baseURL,
    env: { WEB_HOST: 'localhost', WEB_PORT: PORT },
  },
});
