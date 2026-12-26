import { describe, expect, it, vi } from 'vitest';

import {
  createDisconnectedFixture,
  createHexBoard,
  createObstacleFixture,
  createOpenableRouteFixture,
  createUniformFixture,
  createWeightedFixture,
  defaultTraversalPolicy,
  deserializeHexBoard,
  findPath,
  findReachableTiles,
  getHexTile,
  hexDistance,
  hexEquals,
  hexKey,
  neighborTiles,
  pathToReachableTile,
  serializeHexBoard,
  updateHexTiles,
  type HexBoard,
  type HexCoordinate,
  type PathResult,
  type TraversalPolicy,
} from '../../src/index.js';
import { keysOf, randomBoard, seededRandom } from './helpers.js';

const ORIGIN = { q: 0, r: 0 };

function found(result: PathResult) {
  if (!result.found) throw new Error(`Expected a path, got ${result.reason}`);
  return result;
}

/** Cheapest costs by repeated relaxation: slow, but too simple to share a bug with the search. */
function referenceCosts(board: HexBoard, start: HexCoordinate, policy: TraversalPolicy) {
  const costs = new Map([[hexKey(start), 0]]);
  for (let changed = true; changed;) {
    changed = false;
    for (const from of board.tiles.values()) {
      const cost = costs.get(hexKey(from.coordinate));
      if (cost === undefined) continue;
      for (const to of neighborTiles(board, from.coordinate)) {
        const step = policy({ from, to });
        const key = hexKey(to.coordinate);
        if (step !== null && cost + step < (costs.get(key) ?? Infinity)) {
          costs.set(key, cost + step);
          changed = true;
        }
      }
    }
  }
  return costs;
}

function costAlong(board: HexBoard, path: readonly HexCoordinate[], policy: TraversalPolicy) {
  let total = 0;
  for (const [index, coordinate] of path.slice(1).entries()) {
    const from = getHexTile(board, path[index] ?? coordinate);
    const to = getHexTile(board, coordinate);
    if (!from || !to || hexDistance(from.coordinate, to.coordinate) !== 1) return undefined;
    const step = policy({ from, to });
    if (step === null) return undefined;
    total += step;
  }
  return total;
}

/** Depends on the direction and on both tiles, unlike anything a tile can express. */
const climbingPolicy: TraversalPolicy = (step) => {
  const climb = step.to.elevation - step.from.elevation;
  const cost = defaultTraversalPolicy(step);
  return cost === null || climb > 1 ? null : cost + Math.max(0, climb);
};

describe('findPath', () => {
  it('goes straight when nothing is in the way, and includes the start', () => {
    const result = found(findPath(createUniformFixture(), { q: -2, r: 0 }, { q: 2, r: 0 }));
    expect(keysOf(result.path)).toEqual(['-2,0', '-1,0', '0,0', '1,0', '2,0']);
    expect(result.cost).toBe(4);
  });

  it('prefers a longer route that is cheaper', () => {
    const board = createWeightedFixture();
    const result = found(findPath(board, { q: 0, r: 3 }, { q: 6, r: 3 }));
    expect(keysOf(result.path)).toContain('3,4');
    // Seven steps through the forest, instead of six that cost 10.
    expect(result.path).toHaveLength(8);
    expect(result.cost).toBe(8);
  });

  it('goes around obstacles', () => {
    const result = found(findPath(createObstacleFixture(), { q: 1, r: 3 }, { q: 4, r: 3 }));
    expect(keysOf(result.path)).toContain('3,0');
    expect(result.cost).toBeGreaterThan(hexDistance({ q: 1, r: 3 }, { q: 4, r: 3 }));
  });

  it('reports targets that cannot be reached, however near', () => {
    const unreachable = { found: false, reason: 'unreachable' };
    expect(findPath(createDisconnectedFixture(), ORIGIN, { q: 5, r: 0 })).toEqual(unreachable);
    // A tile that exists but cannot be entered.
    expect(findPath(createObstacleFixture(), { q: 2, r: 1 }, { q: 3, r: 1 })).toEqual(unreachable);
  });

  it('reports coordinates without a tile, including malformed ones', () => {
    const board = createUniformFixture();
    const startMissing = { found: false, reason: 'start-not-on-board' };
    expect(findPath(board, { q: 9, r: 0 }, ORIGIN)).toEqual(startMissing);
    expect(findPath(board, { q: NaN, r: 0 }, ORIGIN)).toEqual(startMissing);
    expect(findPath(board, ORIGIN, { q: 0.5, r: 0 })).toEqual({
      found: false,
      reason: 'target-not-on-board',
    });
  });

  it('costs nothing to stay, even on a tile that cannot be entered', () => {
    const water = { q: 3, r: 1 };
    const board = createObstacleFixture();
    expect(findPath(board, water, water)).toEqual({ found: true, path: [water], cost: 0 });
    expect(findPath(board, water, { q: 2, r: 1 })).toMatchObject({ found: true, cost: 1 });
  });

  it('uses the updated board', () => {
    const { board, opening } = createOpenableRouteFixture();
    const [start, target] = [
      { q: 0, r: 1 },
      { q: 6, r: 1 },
    ];
    expect(findPath(board, start, target)).toMatchObject({ reason: 'unreachable' });
    const opened = updateHexTiles(board, opening);
    expect(found(findPath(opened, start, target)).cost).toBe(6);
    expect(findPath(board, start, target)).toMatchObject({ reason: 'unreachable' });
  });

  it('lets a policy block one transition without closing either tile', () => {
    const board = createUniformFixture();
    const target = { q: 1, r: 0 };
    const wall: TraversalPolicy = (step) =>
      hexEquals(step.from.coordinate, ORIGIN) && hexEquals(step.to.coordinate, target)
        ? null
        : defaultTraversalPolicy(step);
    expect(found(findPath(board, ORIGIN, target, { policy: wall })).cost).toBe(2);
    // It only blocks one direction.
    expect(found(findPath(board, target, ORIGIN, { policy: wall })).cost).toBe(1);
  });

  it('lets a policy open what a tile forbids, for one entity and not another', () => {
    const { board } = createOpenableRouteFixture();
    const policyFor = (entity: { swims: boolean }): TraversalPolicy => {
      return (step) =>
        entity.swims && step.to.terrainId === 'water' ? 3 : defaultTraversalPolicy(step);
    };
    const [start, target] = [
      { q: 2, r: 1 },
      { q: 4, r: 1 },
    ];
    const search = (swims: boolean) =>
      findPath(board, start, target, { policy: policyFor({ swims }) });
    expect(found(search(true)).cost).toBe(4);
    expect(search(false)).toMatchObject({ reason: 'unreachable' });
  });

  it('rejects invalid costs from a policy, and broken promises about them', () => {
    const board = createUniformFixture();
    const target = { q: 2, r: 0 };
    for (const cost of [-1, NaN, Infinity]) {
      expect(() => findPath(board, ORIGIN, target, { policy: () => cost })).toThrow(RangeError);
    }
    expect(() => findPath(board, ORIGIN, target, { policy: () => 1, minimumStepCost: 2 })).toThrow(
      'Step cost 1 is lower than minimumStepCost 2',
    );
    expect(() => findPath(board, ORIGIN, target, { minimumStepCost: -1 })).toThrow(RangeError);
  });

  it('visits fewer tiles when it knows the lowest cost', () => {
    const board = createUniformFixture();
    const policy = vi.fn(defaultTraversalPolicy);
    const [start, target] = [
      { q: -3, r: 0 },
      { q: 3, r: 0 },
    ];
    findPath(board, start, target, { policy });
    const dijkstraCalls = policy.mock.calls.length;
    policy.mockClear();
    findPath(board, start, target, { policy, minimumStepCost: 1 });
    expect(policy.mock.calls.length).toBeLessThan(dijkstraCalls / 2);
  });

  it('breaks ties the same way every time, whatever the order of the tiles', () => {
    const board = createUniformFixture();
    const [start, target] = [
      { q: -2, r: -1 },
      { q: 1, r: 2 },
    ];
    const result = found(findPath(board, start, target));
    const shuffled = createHexBoard([...board.tiles.values()].reverse());
    const restored = deserializeHexBoard(serializeHexBoard(board));
    for (const other of [board, shuffled, restored]) {
      expect(findPath(other, start, target)).toEqual(result);
    }
    // Pinned on purpose: a change here changes the routes that players see.
    expect(keysOf(result.path)).toMatchInlineSnapshot(`
      [
        "-2,-1",
        "-1,-1",
        "0,-1",
        "1,-1",
        "1,0",
        "1,1",
        "1,2",
      ]
    `);
  });
});

describe('findReachableTiles', () => {
  const costsOf = (reachable: ReturnType<typeof findReachableTiles>) =>
    Object.fromEntries(reachable.map((tile) => [hexKey(tile.coordinate), tile.cost]));

  it('only contains the start without a budget', () => {
    expect(findReachableTiles(createUniformFixture(), ORIGIN, 0)).toEqual([
      { coordinate: ORIGIN, cost: 0, previous: null },
    ]);
  });

  it('matches the geometric area when every step costs 1', () => {
    const reachable = findReachableTiles(createUniformFixture(), ORIGIN, 2);
    expect(reachable).toHaveLength(19);
    for (const { coordinate, cost } of reachable) {
      expect(cost).toBe(hexDistance(ORIGIN, coordinate));
    }
  });

  it('includes tiles that use the whole budget and nothing beyond it', () => {
    const board = createWeightedFixture();
    const ridge = '3,1';
    expect(costsOf(findReachableTiles(board, { q: 2, r: 1 }, 5))[ridge]).toBe(5);
    expect(costsOf(findReachableTiles(board, { q: 2, r: 1 }, 4.9))[ridge]).toBeUndefined();
  });

  it('stays out of blocked and disconnected tiles', () => {
    const obstacles = findReachableTiles(createObstacleFixture(), ORIGIN, Infinity);
    expect(obstacles).toHaveLength(31);
    expect(costsOf(obstacles)['3,1']).toBeUndefined();
    expect(findReachableTiles(createDisconnectedFixture(), ORIGIN, Infinity)).toHaveLength(7);
  });

  it('follows the policy and the updated board', () => {
    const { board, opening } = createOpenableRouteFixture();
    const start = { q: 2, r: 1 };
    expect(costsOf(findReachableTiles(board, start, 2))['4,1']).toBeUndefined();
    expect(costsOf(findReachableTiles(updateHexTiles(board, opening), start, 2))['4,1']).toBe(2);
    expect(findReachableTiles(board, start, 2, { policy: () => null })).toHaveLength(1);
  });

  it('is empty when the start is not on the board', () => {
    expect(findReachableTiles(createUniformFixture(), { q: 9, r: 9 }, 3)).toEqual([]);
  });

  it.each([-1, NaN])('rejects budget %d', (budget) => {
    expect(() => findReachableTiles(createUniformFixture(), ORIGIN, budget)).toThrow(RangeError);
  });

  it('rebuilds paths', () => {
    const board = createWeightedFixture();
    const start = { q: 2, r: 3 };
    const reachable = findReachableTiles(board, start, 4);
    expect(pathToReachableTile(reachable, start)).toEqual([start]);
    expect(pathToReachableTile(reachable, { q: 3, r: 0 })).toBeUndefined();
    for (const { coordinate, cost } of reachable) {
      const path = pathToReachableTile(reachable, coordinate) ?? [];
      expect(path[0]).toEqual(start);
      expect(path.at(-1)).toEqual(coordinate);
      expect(costAlong(board, path, defaultTraversalPolicy)).toBe(cost);
    }
  });
});

describe('random boards', () => {
  it.each([
    ['the default policy', defaultTraversalPolicy, {}],
    ['a policy, with Dijkstra', climbingPolicy, { policy: climbingPolicy }],
    ['a policy, with A*', climbingPolicy, { policy: climbingPolicy, minimumStepCost: 1 }],
  ])('always gives the lowest cost with %s', (_, policy, options) => {
    const random = seededRandom(4);
    for (let round = 0; round < 15; round += 1) {
      const board = randomBoard(random);
      const start = [...board.tiles.values()][0]?.coordinate ?? ORIGIN;
      const expected = referenceCosts(board, start, policy);

      for (const { coordinate } of board.tiles.values()) {
        const result = findPath(board, start, coordinate, options);
        const cost = expected.get(hexKey(coordinate));
        if (cost === undefined) {
          expect(result).toEqual({ found: false, reason: 'unreachable' });
        } else {
          expect(found(result).cost).toBe(cost);
          expect(costAlong(board, found(result).path, policy)).toBe(cost);
        }
      }

      const budget = 9;
      const reachable = findReachableTiles(board, start, budget, { policy });
      const within = [...expected].filter(([, cost]) => cost <= budget);
      expect(new Map(reachable.map((tile) => [hexKey(tile.coordinate), tile.cost]))).toEqual(
        new Map(within),
      );
    }
  });
});
