import { AnimationClip, Group, NumberKeyframeTrack } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { assetUrl } from '../services/asset-library.ts';
import {
  applicationPage,
  committedAsset,
  committedManifest,
  stubAssetFiles,
} from '../test/fake-assets.ts';
import { isPlayable, loadModel, modelMaterials } from './load-model.ts';
import { gridCellSize, isMesh } from './measure-model.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});
const signal = new AbortController().signal;
const url = '/assets/models/x.glb';

describe('loadModel', () => {
  it.each(committedManifest.assets.map(({ id }) => id))(
    'loads %s with the geometry that the manifest describes',
    async (id) => {
      stubAssetFiles();
      const { runtime, runtimePath } = committedAsset(id);
      const model = await loadModel(assetUrl(runtimePath), signal);
      expect(runtime).toMatchObject(model.metrics);
      expect(model.clips.map(({ name }) => name)).toEqual(
        runtime?.animations.map(({ name }) => name),
      );
    },
  );

  it('frees its own geometry and materials', async () => {
    stubAssetFiles();
    const model = await loadModel(assetUrl(committedAsset('geometry-test').runtimePath), signal);
    const disposed = vi.fn();
    let expected = 0;
    model.scene.traverse((object) => {
      if (!isMesh(object)) return;
      expected += 1;
      object.geometry.addEventListener('dispose', disposed);
    });
    for (const material of modelMaterials(model.scene)) {
      expected += 1;
      material.addEventListener('dispose', disposed);
    }
    model.dispose();
    expect(disposed).toHaveBeenCalledTimes(expected);
  });

  it.each([
    ['a missing file', () => new Response(null, { status: 404 }), 'answered 404'],
    ['the application page', applicationPage, 'does not exist'],
    ['another format', () => new Response('not a model at all'), 'is not a GLB'],
    [
      'a damaged file',
      () => new Response('glTF\x02\0\0\0\xff\0\0\0garbage'),
      'could not be parsed',
    ],
  ])('explains %s', async (_, answer, message) => {
    stubAssetFiles({ [url]: answer });
    await expect(loadModel(url, signal)).rejects.toThrow(message);
  });
});

it('recognizes clips that move nothing', () => {
  const root = new Group();
  root.name = 'root';
  const track = (node: string) => new NumberKeyframeTrack(`${node}.position[x]`, [0, 1], [0, 1]);
  expect(isPlayable(new AnimationClip('a', 1, [track('root')]), root)).toBe(true);
  expect(isPlayable(new AnimationClip('b', 1, [track('other')]), root)).toBe(false);
  expect(isPlayable(new AnimationClip('c', 0, [track('root')]), root)).toBe(false);
  expect(isPlayable(new AnimationClip('d', 1, []), root)).toBe(false);
});

it('fits the grid to the size of the model', () => {
  expect(gridCellSize({ x: 0.9, y: 2.9, z: 0.9 })).toBe(1);
  expect(gridCellSize({ x: 0.04, y: 0.02, z: 0 })).toBeCloseTo(0.01);
  expect(gridCellSize({ x: 0, y: 0, z: 0 })).toBeGreaterThan(0);
});
