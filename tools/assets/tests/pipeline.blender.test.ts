/*
 * Runs the real Blender. Not part of `pnpm test`: use `pnpm test:blender`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Box3, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

import { describeAsset } from '../src/assets.ts';
import { resolveBlender, runBlender, type RunOptions } from '../src/blender.ts';
import { definitionSchema, loadDefinitions } from '../src/definitions.ts';
import { runDoctor } from '../src/doctor.ts';
import { sha256 } from '../src/files.ts';
import { buildModel, isPreviewCurrent, renderPreviews } from '../src/pipeline.ts';
import { assetPaths, createWorkspace, repositoryRoot } from '../src/workspace.ts';
import { temporaryWorkspace } from './temporary-workspace.ts';

const envFile = path.join(repositoryRoot, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const TIMEOUT_MS = 120_000;
let options: RunOptions;
beforeAll(() => {
  options = { executable: resolveBlender(process.env), timeoutMs: TIMEOUT_MS };
});

const committed = createWorkspace();
const definitions = loadDefinitions(committed);
const find = (id: string) => {
  const definition = definitions.find((each) => each.id === id);
  if (!definition) throw new Error(`${id} is not registered`);
  return definition;
};
const load = async (file: string) => {
  const { scene } = await new GLTFLoader().parseAsync(
    new Uint8Array(readFileSync(file)).buffer,
    '',
  );
  return scene;
};
const center = (root: Object3D, name: string) => {
  const object = root.getObjectByName(name);
  if (!object) throw new Error(`There is no "${name}"`);
  const { min, max } = new Box3().setFromObject(object, true);
  return min.add(max).divideScalar(2);
};

it('passes the doctor', async () => {
  const checks = await runDoctor(committed, process.env, TIMEOUT_MS);
  expect(checks.filter(({ isOk }) => !isOk)).toEqual([]);
});

describe('generators', () => {
  it.each(definitions.filter(({ generator }) => generator).map(({ id }) => id))(
    '%s reproduces the committed model',
    async (id) => {
      const workspace = temporaryWorkspace();
      const definition = find(id);
      const paths = assetPaths(workspace, definition);
      const { hasChanged, issues } = await buildModel(workspace, definition, 'generator', options);
      expect(hasChanged).toBe(true);
      expect(issues).toEqual([]);
      expect(existsSync(paths.blend)).toBe(true);
      expect(sha256(readFileSync(paths.glb))).toBe(
        sha256(readFileSync(assetPaths(committed, definition).glb)),
      );

      const again = await buildModel(workspace, definition, 'generator', options);
      expect(again.hasChanged).toBe(false);
    },
  );

  it('keep the orientation: up is +Y, the front is +Z and Blender’s right is +X', async () => {
    const scene = await load(assetPaths(committed, find('geometry-test')).glb);
    expect(center(scene, 'front-marker').z).toBeGreaterThan(0.4);
    expect(center(scene, 'cube').x).toBeCloseTo(-0.6);
    expect(center(scene, 'ball').x).toBeCloseTo(0.6);
    expect(center(scene, 'ball').y).toBeCloseTo(0.38);
  });

  it('replace nothing when the result breaks the specification', async () => {
    const workspace = temporaryWorkspace();
    const definition = find('column-test');
    const dimensions = { x: 1, y: 1, z: 1 };
    const wrong = { ...definition, expected: { ...definition.expected, dimensions } };
    await expect(buildModel(workspace, wrong, 'generator', options)).rejects.toThrow(
      /nothing was replaced[^]*UNEXPECTED_DIMENSIONS/,
    );
    expect(existsSync(assetPaths(workspace, definition).glb)).toBe(false);
  });

  it('fail with the Python error', async () => {
    const job = { command: 'generate', blend: 'x.blend', glb: 'x.glb' } as const;
    for (const [generator, reason] of [
      ['diagnostics/missing', 'ModuleNotFoundError'],
      ['../run', 'Invalid generator'],
    ] as const) {
      await expect(runBlender({ ...job, generator }, options)).rejects.toThrow(reason);
    }
  });
});

it('exports a .blend made by hand, and renders every view', async () => {
  const workspace = temporaryWorkspace();
  const rest = { ...find('animation-test'), generator: undefined };
  const manual = definitionSchema.parse({ ...rest, id: 'manual' });
  const paths = assetPaths(workspace, manual);
  mkdirSync(path.dirname(paths.blend), { recursive: true });
  const original = readFileSync(assetPaths(committed, find('animation-test')).blend);
  writeFileSync(paths.blend, original);

  await buildModel(workspace, manual, 'blend', options);
  expect(readFileSync(paths.blend).equals(original)).toBe(true);
  expect(isPreviewCurrent(workspace, manual)).toBe(false);

  const files = await renderPreviews(workspace, manual, ['perspective', 'front'], options);
  expect(files).toEqual([paths.preview, path.join(paths.review, 'blender-front.png')]);
  for (const file of files) {
    const png = readFileSync(file);
    expect(png.toString('latin1', 1, 4)).toBe('PNG');
    // A single colour would compress to far less.
    expect(png.length).toBeGreaterThan(10_000);
  }
  expect(isPreviewCurrent(workspace, manual)).toBe(true);
  expect((await describeAsset(workspace, manual))?.runtime?.animations).toEqual([
    { name: 'turn-and-bob', durationSeconds: 2 },
  ]);
});
