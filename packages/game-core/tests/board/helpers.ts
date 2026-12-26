import {
  createHexBoard,
  hexesInRadius,
  type HexBoard,
  type HexCoordinate,
} from '../../src/index.js';

/** Small seeded generator (mulberry32), so that randomized tests are reproducible. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomInteger(random: () => number, minimum: number, maximum: number): number {
  return minimum + Math.floor(random() * (maximum - minimum + 1));
}

export function randomHex(random: () => number, extent: number): HexCoordinate {
  return { q: randomInteger(random, -extent, extent), r: randomInteger(random, -extent, extent) };
}

/** Radius 5 with missing tiles, obstacles and costs from 1 to 6. */
export function randomBoard(random: () => number): HexBoard {
  return createHexBoard(
    hexesInRadius({ q: 0, r: 0 }, 5)
      .filter(() => random() > 0.1)
      .map((coordinate) => ({
        coordinate,
        terrainId: 'grass',
        elevation: randomInteger(random, 0, 3),
        traversable: random() > 0.2,
        movementCost: randomInteger(random, 1, 6),
      })),
  );
}

export function keysOf(coordinates: Iterable<HexCoordinate>): string[] {
  return Array.from(coordinates, ({ q, r }) => `${String(q)},${String(r)}`);
}
