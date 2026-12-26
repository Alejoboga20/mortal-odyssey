import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished } from 'vitest';

import type { z } from 'zod';

import type { definitionSchema } from '../src/definitions.ts';
import { createWorkspace, type Workspace } from '../src/workspace.ts';

/** An empty repository that is removed after the test. */
export function temporaryWorkspace(): Workspace {
  const root = mkdtempSync(path.join(tmpdir(), 'asset-test-'));
  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const workspace = createWorkspace(root);
  for (const directory of [workspace.metadata, workspace.sourceModels, workspace.publicAssets]) {
    mkdirSync(directory, { recursive: true });
  }
  return workspace;
}

type DefinitionInput = z.input<typeof definitionSchema>;

/** Matches the triangle of `createGlb`. */
export const triangle: DefinitionInput = {
  id: 'triangle',
  name: 'Triangle',
  category: 'tests',
  provenance: { origin: 'generated', license: 'none' },
  expected: { dimensions: { x: 1, y: 1, z: 0 }, placement: 'ground' },
};

export function write(file: string, content: string | Uint8Array): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

export function register(
  workspace: Workspace,
  definition: Record<string, unknown>,
  file = 'tests/triangle.json',
): void {
  write(path.join(workspace.metadata, file), JSON.stringify(definition));
}
