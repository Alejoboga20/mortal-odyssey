import { HEX_DIRECTIONS, hexKey, hexNeighbor, type HexDirection } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { committedAsset } from '../../test/fake-assets.ts';
import { BOARDS, isForest, MOVEMENT, TILE_PATHS, TILES } from './forest-layout.ts';

it('only names registered tiles, with the paths that they were made with', () => {
  for (const [id, path] of Object.entries(TILE_PATHS)) {
    expect(committedAsset(id).parameters?.path ?? []).toEqual(path);
  }
  expect(new Set(TILES.map(({ assetId }) => assetId))).toEqual(new Set(Object.keys(TILE_PATHS)));
});

it('continues every path on the next tile, within and between both kinds of terrain', () => {
  const tiles = new Map(TILES.map((tile) => [hexKey(tile.coordinate), tile]));
  const crosses = ({ assetId, turns }: (typeof TILES)[number], edge: number) =>
    (TILE_PATHS[assetId] ?? []).some((each) => (each + turns) % 6 === edge % 6);
  const connections: string[] = [];
  for (const tile of TILES) {
    for (const edge of HEX_DIRECTIONS.keys()) {
      const next = tiles.get(hexKey(hexNeighbor(tile.coordinate, edge as HexDirection)));
      if (!next) continue;
      expect(crosses(next, edge + 3), `${hexKey(tile.coordinate)}, edge ${edge}`).toBe(
        crosses(tile, edge),
      );
      if (crosses(tile, edge) && edge < 3) {
        connections.push(isForest(tile) === isForest(next) ? 'same' : 'different');
      }
    }
  }
  expect(connections.sort()).toEqual(['different', 'different', 'same', 'same', 'same', 'same']);
});

it('shows all three states of exploration, forest and plains within reach, and a path', () => {
  const states = BOARDS.fog.tiles.map(({ status }) => status);
  expect(new Set(states)).toEqual(new Set(['visible', 'discovered', 'unknown']));
  const reached = new Set(MOVEMENT.reachable.map(hexKey));
  const kinds = TILES.filter(({ coordinate }) => reached.has(hexKey(coordinate))).map(isForest);
  expect(new Set(kinds)).toEqual(new Set([true, false]));
  expect(MOVEMENT.path.length).toBeGreaterThan(2);
});
