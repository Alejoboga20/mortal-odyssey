import { existsSync } from 'node:fs';
import path from 'node:path';

import { resolveTestDatabaseUrl } from '@mortal-odyssey/database/testing';
import { defineConfig, devices } from '@playwright/test';

const repositoryRoot = path.join(import.meta.dirname, '..');
const envFile = path.join(repositoryRoot, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Not the development ports, so tests can run next to `pnpm dev`.
const SERVER_PORT = '3100';
const WEB_PORT = '5273';
/** Resolves to this machine, but is no secure context, like a homelab hostname over HTTP. */
const INSECURE_HOST = 'homelab.test';
const baseURL = `http://localhost:${WEB_PORT}`;

const env = {
  SERVER_HOST: '127.0.0.1',
  SERVER_PORT,
  WEB_HOST: 'localhost',
  WEB_PORT,
  WEB_ALLOWED_HOSTS: INSECURE_HOST,
  CORS_ORIGINS: baseURL,
  DATABASE_URL: resolveTestDatabaseUrl(process.env),
};

const chrome = devices['Desktop Chrome'];

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    // Makes no assumption about WebGL.
    {
      name: 'functional',
      testMatch: ['functional.spec.ts', 'input.spec.ts', 'display.spec.ts'],
      use: {
        ...chrome,
        launchOptions: { args: [`--host-resolver-rules=MAP ${INSECURE_HOST} localhost`] },
      },
    },
    {
      name: 'no-webgl',
      testMatch: 'no-webgl.spec.ts',
      use: { ...chrome, launchOptions: { args: ['--disable-3d-apis'] } },
    },
    {
      // Renders on the CPU, so it needs no GPU. Run with `pnpm test:e2e:graphics`.
      name: 'graphics',
      testMatch: 'graphics.spec.ts',
      use: {
        ...chrome,
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
  ],
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: path.join(repositoryRoot, 'apps/server'),
      url: `http://127.0.0.1:${SERVER_PORT}/api/health`,
      env,
    },
    {
      command: 'pnpm exec vite --mode e2e',
      cwd: path.join(repositoryRoot, 'apps/web'),
      url: baseURL,
      env,
    },
  ],
});
