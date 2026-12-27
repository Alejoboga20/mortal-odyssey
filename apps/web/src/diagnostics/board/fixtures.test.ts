import {
  boundaryTiles,
  findPath,
  findReachableTiles,
  getHexTile,
  hexKey,
  updateHexTiles,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { committedAsset } from '../../test/fake-assets.ts';
import { BOARD_FIXTURES, CROSSING, DEFAULT_FIXTURE } from './fixtures.ts';
import { CHARACTER_IDS } from './party.ts';

describe.each(BOARD_FIXTURES.map((fixture) => [fixture.id, fixture] as const))(
  'fixture %s',
  (_, { board, start, models }) => {
    it('starts every character on a different tile that can be entered', () => {
      for (const id of CHARACTER_IDS) {
        expect(getHexTile(board, start[id])?.traversable, id).toBe(true);
      }
      expect(new Set(CHARACTER_IDS.map((id) => hexKey(start[id]))).size).toBe(4);
    });

    it('places registered models on tiles that nobody can enter', () => {
      for (const { assetId, coordinate } of models) {
        expect(committedAsset(assetId).id).toBe(assetId);
        expect(getHexTile(board, coordinate)).toMatchObject({
          terrainId: 'grass',
          traversable: false,
        });
      }
    });
  },
);

describe('integration board', () => {
  const { board } = DEFAULT_FIXTURE;
  const tiles = [...board.tiles.values()];
  const origin = { q: 0, r: 0 };
  const connected = (from = board) => findReachableTiles(from, origin, Infinity);

  it('has every kind of variation', () => {
    expect(new Set(tiles.map(({ terrainId }) => terrainId))).toEqual(
      new Set(['grass', 'forest', 'mountain', 'water', 'coast']),
    );
    expect(new Set(tiles.map(({ elevation }) => elevation)).size).toBeGreaterThan(1);
    expect(new Set(tiles.map(({ movementCost }) => movementCost)).size).toBeGreaterThan(1);
    // The hole west of the middle.
    expect(getHexTile(board, { q: -2, r: 0 })).toBeUndefined();
    expect(boundaryTiles(board).length).toBeGreaterThan(20);
  });

  it('is divided until the crossing opens', () => {
    const east = { q: 3, r: 0 };
    expect(findPath(board, origin, east)).toEqual({ found: false, reason: 'unreachable' });
    const opened = updateHexTiles(board, [{ coordinate: CROSSING, traversable: true }]);
    expect(findPath(opened, origin, east)).toMatchObject({ found: true });
    expect(connected(opened).length).toBeGreaterThan(connected().length + 20);
  });

  it('has a longer way that is cheaper than the direct one', () => {
    const cheaperDetours = connected().filter(({ coordinate, cost }) => {
      const result = findPath(board, origin, coordinate);
      const uniform = updateHexTiles(
        board,
        tiles.map((tile) => ({ coordinate: tile.coordinate, movementCost: 1 })),
      );
      const shortest = findPath(uniform, origin, coordinate);
      return result.found && shortest.found && result.path.length - 1 > shortest.cost && cost > 0;
    });
    expect(cheaperDetours).not.toHaveLength(0);
  });
});
