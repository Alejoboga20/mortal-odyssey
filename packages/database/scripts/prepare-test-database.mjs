// Creates the isolated test database if needed and applies pending migrations.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { ensureDatabaseExists, resolveTestDatabaseUrl } from '../dist/testing.js';

const packageRoot = path.join(import.meta.dirname, '..');
const envFile = path.join(packageRoot, '../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

try {
  const url = resolveTestDatabaseUrl(process.env);
  await ensureDatabaseExists(url);
  const { status } = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: packageRoot,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
  process.exitCode = status ?? 1;
} catch (error) {
  console.error('Could not prepare the test database. Is PostgreSQL running? Try "pnpm db:up".');
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
