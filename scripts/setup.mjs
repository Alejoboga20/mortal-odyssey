// Prepares the local development environment. Safe to run repeatedly: it never
// overwrites .env, touches the database or changes anything outside this repository.
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');

function run(command, args) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const { status } = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

const major = Number(process.versions.node.split('.')[0]);
if (major !== 24 && major !== 26) {
  console.error(`Node.js 24 or 26 is required, found ${process.version}. Try "nvm install".`);
  process.exit(1);
}

const envFile = path.join(root, '.env');
if (existsSync(envFile)) {
  console.log('.env already exists, leaving it unchanged.');
} else {
  copyFileSync(path.join(root, '.env.example'), envFile, constants.COPYFILE_EXCL);
  console.log('Created .env from .env.example.');
}

run('pnpm', ['install', '--frozen-lockfile']);
run('pnpm', ['db:generate']);

const docker = spawnSync('docker', ['compose', 'version'], { stdio: 'ignore' });
if (docker.status !== 0) {
  console.warn('\nDocker with Compose v2 was not found. Install it to run PostgreSQL locally.');
}

console.log(`
Setup complete. Next:
  pnpm db:up               start PostgreSQL
  pnpm dev                 start the frontend and the backend
  pnpm test:e2e:install    download the browser for end-to-end tests (optional)`);
