/* Run with `pnpm --filter @mortal-odyssey/game-core exec vitest bench --run --reporter=verbose`. Not part of `pnpm check`. */
import { describe, it } from 'vitest';

import {
  createHexBoard,
  defaultTraversalPolicy,
  findPath,
  findReachableTiles,
  hexesInRadius,
  updateHexTiles,
} from '../../src/index.js';
import { randomInteger, seededRandom } from './helpers.js';

describe.each([10, 30])('hexagonal board of radius %i', (radius) => {
  const random = seededRandom(5);
  const board = createHexBoard(
    hexesInRadius({ q: 0, r: 0 }, radius).map((coordinate) => ({
      coordinate,
      terrainId: 'grass',
      elevation: 0,
      traversable: coordinate.r === 0 || random() > 0.2,
      movementCost: randomInteger(random, 1, 4),
    })),
  );
  const [west, east] = [
    { q: -radius, r: 0 },
    { q: radius, r: 0 },
  ];

  it('is measured', async ({ bench }) => {
    await bench.compare(
      bench('A* from side to side', () => {
        findPath(board, west, east);
      }),
      bench('Dijkstra from side to side', () => {
        findPath(board, west, east, { policy: defaultTraversalPolicy });
      }),
      bench('reachable tiles, budget 10', () => {
        findReachableTiles(board, { q: 0, r: 0 }, 10);
      }),
      bench('update one tile', () => {
        updateHexTiles(board, [{ coordinate: { q: 0, r: 0 }, elevation: 1 }]);
      }),
      { time: 300, warmupTime: 100 },
    );
  });
});
