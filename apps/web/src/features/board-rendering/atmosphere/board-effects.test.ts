import { hexesInRadius } from '@mortal-odyssey/game-core';
import { MeshStandardMaterial, PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';

import { createBoardModel } from '../adapters/board-model.ts';
import { BoardEffects } from './board-effects.ts';
import { explorationAreaOf } from './exploration-field.ts';

const boardOf = (radius: number) =>
  createBoardModel({
    tiles: hexesInRadius({ q: 0, r: 0 }, radius).map((coordinate) => ({
      coordinate,
      terrainId: 'plains',
      elevation: 0,
      traversable: true,
      movementCost: 1,
    })),
  });

it('follows a board of another size, in the uniforms that materials already have', () => {
  const effects = new BoardEffects(boardOf(2));
  const { explorationMap, explorationArea } = effects.uniforms;
  const [texture, area] = [explorationMap.value, explorationArea.value];
  const larger = boardOf(4);
  effects.show(larger);
  expect(effects.uniforms.explorationMap).toBe(explorationMap);
  expect(explorationMap.value).not.toBe(texture);
  expect(explorationArea.value).toBe(area);
  // The clouds are as large as this area, so they always cover the whole board.
  const { minX, minZ, width, depth } = explorationAreaOf(larger);
  expect(area.toArray()).toEqual([minX, minZ, 1 / width, 1 / depth]);
});

it('fades scenery, but never the ground', () => {
  const effects = new BoardEffects(boardOf(1));
  const [ground, tree] = [new MeshStandardMaterial(), new MeshStandardMaterial()];
  effects.applyTo(ground);
  effects.applyTo(tree, { isOccluder: true });
  expect([ground.alphaToCoverage, tree.alphaToCoverage]).toEqual([false, true]);
  expect(ground.customProgramCacheKey()).not.toBe(tree.customProgramCacheKey());
});

it('holds clouds in place for people who prefer less motion', () => {
  const [moving, still] = [new BoardEffects(boardOf(1)), new BoardEffects(boardOf(1), true)];
  for (const effects of [moving, still]) effects.advance(0.05, new PerspectiveCamera());
  expect(moving.uniforms.seconds.value).toBeCloseTo(0.05);
  expect(still.uniforms.seconds.value).toBe(0);
});
