import { HEX_DIRECTIONS, hexKey, hexNeighbor, type HexDirection } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { committedAsset } from '../../test/fake-assets.ts';
import { reviewAssetIds, TILE_PATHS, TILES } from './review-layout.ts';

it('only names registered assets, with the paths that they were made with', () => {
  for (const id of reviewAssetIds) expect(committedAsset(id).id).toBe(id);
  for (const [id, path] of Object.entries(TILE_PATHS)) {
    expect(committedAsset(id).parameters?.path ?? []).toEqual(path);
  }
});

it('continues every path on the next tile', () => {
  const crossed = new Map(
    TILES.map(({ coordinate, assetId, turns }) => [
      hexKey(coordinate),
      (TILE_PATHS[assetId] ?? []).map((edge) => (edge + turns) % 6),
    ]),
  );
  let continued = 0;
  for (const { coordinate } of TILES) {
    for (const edge of HEX_DIRECTIONS.keys()) {
      const neighbor = crossed.get(hexKey(hexNeighbor(coordinate, edge as HexDirection)));
      if (!neighbor) continue;
      const isCrossed = crossed.get(hexKey(coordinate))?.includes(edge) ?? false;
      expect(neighbor.includes((edge + 3) % 6)).toBe(isCrossed);
      if (isCrossed) continued += 1;
    }
  }
  // Five tiles in a row, each connection seen from both sides.
  expect(continued).toBe(8);
});
