// Verifies that workspace packages only depend on each other as described in
// docs/ARCHITECTURE.md. The allowed graph is acyclic, so passing implies no cycles
// between packages. pnpm's strict node_modules prevents importing undeclared packages.
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SCOPE = '@mortal-odyssey/';
const TOOLING = ['eslint-config', 'typescript-config'];

/** @type {Record<string, string[]>} */
const allowed = {
  web: ['game-core', 'game-content', 'contracts'],
  server: ['game-core', 'game-content', 'contracts', 'database'],
  'game-content': ['game-core'],
  'game-core': [],
  contracts: [],
  database: [],
  'eslint-config': [],
  'typescript-config': [],
  'asset-tools': ['contracts'],
  e2e: ['web', 'server', 'database', 'contracts'],
};

const root = path.join(import.meta.dirname, '..');
const problems = [];

for (const file of globSync('{apps/*,packages/*,tools/*,e2e}/package.json', { cwd: root })) {
  const manifest = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  const name = manifest.name.replace(SCOPE, '');
  const rules = allowed[name];
  if (!rules) {
    problems.push(`${file}: "${name}" has no entry in scripts/check-boundaries.mjs`);
    continue;
  }

  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    for (const dependency of Object.keys(manifest[field] ?? {})) {
      if (!dependency.startsWith(SCOPE)) continue;
      const target = dependency.replace(SCOPE, '');
      const isTooling = field === 'devDependencies' && TOOLING.includes(target);
      if (!isTooling && !rules.includes(target)) {
        problems.push(`${file}: "${name}" must not depend on "${target}" (${field})`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`Package boundary violations:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('Package boundaries OK');
