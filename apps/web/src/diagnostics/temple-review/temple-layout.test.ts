import { hexKey } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { committedAsset } from '../../test/fake-assets.ts';
import {
  BOARD_SCALE,
  FACING,
  isBuiltOn,
  LAYOUTS,
  reviewAssetIds,
  SOLDIER_TILE,
  templePlacements,
  TEMPLES,
  TILES,
} from './temple-layout.ts';

it('only names registered assets', () => {
  for (const id of reviewAssetIds) expect(committedAsset(id).id).toBe(id);
});

it('stands temples on tiles of the board, never on the soldier', () => {
  const tiles = new Set(TILES.map(({ coordinate }) => hexKey(coordinate)));
  expect(tiles.has(hexKey(SOLDIER_TILE))).toBe(true);
  for (const layout of LAYOUTS) {
    const temples = templePlacements(layout, 'building-temple-base');
    for (const { coordinate } of temples) expect(tiles.has(hexKey(coordinate))).toBe(true);
    expect(isBuiltOn(SOLDIER_TILE, temples)).toBe(false);
  }
});

it.each(TEMPLES)('%s fits on one tile when it looks at an edge', (id) => {
  const { x: width, z: depth } = committedAsset(id).runtime?.dimensions ?? { x: 9, z: 9 };
  const inside = Math.sqrt(3) / 2;
  for (const [x, z] of [
    [width / 2, depth / 2],
    [width / 2, -depth / 2],
    [-width / 2, depth / 2],
    [-width / 2, -depth / 2],
  ] as const) {
    const [sin, cos] = [Math.sin(FACING), Math.cos(FACING)];
    const [worldX, worldZ] = [(x * cos + z * sin) * BOARD_SCALE, (z * cos - x * sin) * BOARD_SCALE];
    for (let edge = 0; edge < 6; edge += 1) {
      const angle = (edge * Math.PI) / 3;
      expect(worldX * Math.cos(angle) + worldZ * Math.sin(angle)).toBeLessThan(inside);
    }
  }
});
