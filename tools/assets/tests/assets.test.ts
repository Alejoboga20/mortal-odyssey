import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { zstdDecompressSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import {
  buildManifest,
  checkRegistry,
  describeAsset,
  generatorHash,
  validateGlb,
  writeBuildRecord,
  writeManifest,
} from '../src/assets.ts';
import { definitionSchema, loadDefinitions } from '../src/definitions.ts';
import { sha256, stripPngNotes } from '../src/files.ts';
import { assetPaths, createWorkspace, type Workspace } from '../src/workspace.ts';
import { createGlb } from './glb.ts';
import { register, temporaryWorkspace, triangle, write } from './temporary-workspace.ts';

const definition = definitionSchema.parse(triangle);
const codes = async (glb: Uint8Array, changes: object = {}) => {
  const { issues } = await validateGlb(definitionSchema.parse({ ...triangle, ...changes }), glb);
  return issues.map(({ code }) => code);
};
const source = {
  objectCount: 1,
  vertexCount: 3,
  polygonCount: 1,
  triangleCount: 1,
  materialCount: 0,
};

function publish(workspace: Workspace, glb = createGlb()) {
  register(workspace, triangle);
  write(assetPaths(workspace, definition).glb, glb);
}

describe('validateGlb', () => {
  it('accepts and measures a valid model', async () => {
    const { issues, runtime } = await validateGlb(definition, createGlb());
    expect(issues).toEqual([]);
    expect(runtime).toEqual({
      lowestPoint: 0,
      statistics: {
        vertexCount: 3,
        triangleCount: 1,
        meshCount: 1,
        materialCount: 1,
        dimensions: { x: 1, y: 1, z: 0 },
        textures: [],
        animations: [],
      },
    });
  });

  it('rejects files that are not GLB, are cut off or have no geometry', async () => {
    expect(await codes(Buffer.from('<!doctype html>'))).not.toEqual([]);
    expect(await codes(createGlb().subarray(0, 200))).not.toEqual([]);
    const empty = createGlb({ document: { nodes: [{ name: 'empty' }], meshes: undefined } });
    expect(await codes(empty)).toContain('EMPTY_GEOMETRY');
  });

  it('rejects numbers that are not finite', async () => {
    expect(await codes(createGlb({ positions: [0, 0, 0, 1, 0, 0, 0, NaN, 0] }))).not.toEqual([]);
  });

  it('rejects missing materials and external files', async () => {
    const meshes = [{ primitives: [{ attributes: { POSITION: 0 }, material: 7 }] }];
    expect(await codes(createGlb({ document: { meshes } }))).toContain('UNRESOLVED_REFERENCE');
    const images = [{ uri: 'missing.png' }];
    expect(await codes(createGlb({ document: { images } }))).toContain('EXTERNAL_RESOURCE');
  });

  it('notices wrong size, orientation, placement and animations', async () => {
    expect(await codes(createGlb({ node: { scale: [100, 100, 100] } }))).toEqual([
      'UNEXPECTED_DIMENSIONS',
      'UNEXPECTED_DIMENSIONS',
    ]);
    // Lying on its back, as after converting the axes twice.
    const rotation = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    expect(await codes(createGlb({ node: { rotation } }))).toEqual([
      'UNEXPECTED_DIMENSIONS',
      'UNEXPECTED_DIMENSIONS',
    ]);
    const raised = createGlb({ node: { translation: [0, 0.5, 0] } });
    expect(await codes(raised)).toEqual(['NOT_ON_GROUND']);
    expect(await codes(raised, { expected: { ...triangle.expected, placement: 'free' } })).toEqual(
      [],
    );
    const expected = { ...triangle.expected, animations: ['walk'] };
    expect(await codes(createGlb(), { expected })).toEqual(['UNEXPECTED_ANIMATIONS']);
  });

  it('only warns about the budgets of the asset itself', async () => {
    const { issues } = await validateGlb(
      definitionSchema.parse({ ...triangle, budgets: { maxFileSizeBytes: 10, maxTriangles: 1 } }),
      createGlb(),
    );
    expect(issues).toMatchObject([{ severity: 'warning', code: 'OVER_BUDGET' }]);
  });
});

describe('registry', () => {
  it('writes the same manifest every time, without source paths', async () => {
    const workspace = temporaryWorkspace();
    publish(workspace);
    const definitions = loadDefinitions(workspace);
    const built = await buildManifest(workspace, definitions);
    writeManifest(workspace, built.manifest);
    const first = readFileSync(workspace.manifest, 'utf8');
    writeManifest(workspace, (await buildManifest(workspace, definitions)).manifest);
    expect(readFileSync(workspace.manifest, 'utf8')).toBe(first);
    expect(first).not.toContain(workspace.root);
    expect(first).not.toContain('assets/source');
    expect(checkRegistry(workspace, definitions, built)).toEqual([]);
  });

  it('reports missing models, an old manifest and files of nobody', async () => {
    const workspace = temporaryWorkspace();
    register(workspace, triangle);
    write(path.join(workspace.publicAssets, 'models/tests/unknown.glb'), createGlb());
    const definitions = loadDefinitions(workspace);
    const built = await buildManifest(workspace, definitions);
    expect(built.manifest.assets).toEqual([]);
    expect(checkRegistry(workspace, definitions, built)).toEqual([
      expect.stringContaining('triangle: there is no GLB'),
      expect.stringContaining('manifest.json does not match'),
      expect.stringContaining('models/tests/unknown.glb'),
    ]);
  });

  it('keeps an unreadable model in the manifest, with its problem', async () => {
    const workspace = temporaryWorkspace();
    publish(workspace, Buffer.from('broken'));
    const { manifest } = await buildManifest(workspace, loadDefinitions(workspace));
    expect(manifest.assets[0]?.runtime).toBeUndefined();
    expect(manifest.assets[0]?.issues).toContainEqual(
      expect.objectContaining({ severity: 'error' }),
    );
  });

  it('notices changes made behind the back of the pipeline', async () => {
    const workspace = temporaryWorkspace();
    const generated = definitionSchema.parse({ ...triangle, generator: 'diagnostics/column' });
    const paths = assetPaths(workspace, generated);
    const issues = async () => (await describeAsset(workspace, generated))?.issues ?? [];
    write(paths.glb, createGlb());
    write(paths.preview, 'png');
    expect(await issues()).toMatchObject([{ code: 'INCOMPLETE_SOURCE' }]);

    write(paths.blend, 'blend');
    const glbSha256 = sha256(createGlb());
    const record = {
      blenderVersion: '4.5.0',
      generatorSha256: generatorHash(workspace, 'diagnostics/column'),
      glbSha256,
      previewGlbSha256: glbSha256,
      source,
    };
    writeBuildRecord(paths.buildRecord, record);
    expect(await issues()).toEqual([]);

    writeBuildRecord(paths.buildRecord, { ...record, generatorSha256: 'old' });
    expect(await issues()).toMatchObject([{ severity: 'error', code: 'OUTDATED' }]);
    writeBuildRecord(paths.buildRecord, { ...record, previewGlbSha256: 'old' });
    expect(await issues()).toMatchObject([{ severity: 'warning', code: 'NO_PREVIEW' }]);
    writeBuildRecord(paths.buildRecord, { ...record, glbSha256: 'old' });
    expect(await issues()).toContainEqual(expect.objectContaining({ code: 'MODIFIED_GLB' }));
    rmSync(paths.glb);
    expect(await describeAsset(workspace, generated)).toBeNull();
  });
});

describe('committed assets', () => {
  const workspace = createWorkspace();
  const definitions = loadDefinitions(workspace);

  it('are valid, and the manifest is current', async () => {
    const built = await buildManifest(workspace, definitions);
    expect(checkRegistry(workspace, definitions, built)).toEqual([]);
    expect(built.manifest.assets.flatMap(({ issues }) => issues)).toEqual([]);
  });

  it('contain no information about the machine that made them', () => {
    for (const each of definitions) {
      const { blend, preview } = assetPaths(workspace, each);
      const scene = zstdDecompressSync(readFileSync(blend)).toString('latin1');
      expect(scene).toContain('BLENDER');
      expect(scene).not.toMatch(/\/(?:Users|home)\/\w/);
      const png = readFileSync(preview);
      expect(stripPngNotes(png).equals(png)).toBe(true);
    }
  });
});
