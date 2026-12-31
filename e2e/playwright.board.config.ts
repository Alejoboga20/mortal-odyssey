import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

/*
 * The Board Sandbox only needs the frontend, so this runs without a backend or PostgreSQL.
 * Renders on the CPU, like the graphics project.
 */
const PORT = '5275';
const baseURL = `http://localhost:${PORT}`;
const chrome = devices['Desktop Chrome'];

export default defineConfig({
  testDir: 'tests/board',
  outputDir: 'test-results/board',
  forbidOnly: !!process.env['CI'],
  // Most of each test is waiting, so its tests run side by side.
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: { ...chrome, baseURL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'graphics',
      testMatch: ['board-sandbox.spec.ts', 'board-integration.spec.ts', 'gameplay-sandbox.spec.ts'],
      use: { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
    },
    {
      name: 'no-webgl',
      testMatch: 'board-no-webgl.spec.ts',
      use: { launchOptions: { args: ['--disable-3d-apis'] } },
    },
  ],
  webServer: {
    // Its own mode, and so its own cache: other tests may run at the same time.
    command: 'pnpm exec vite --mode e2e-board',
    cwd: path.join(import.meta.dirname, '../apps/web'),
    url: baseURL,
    env: { WEB_HOST: 'localhost', WEB_PORT: PORT },
  },
});
