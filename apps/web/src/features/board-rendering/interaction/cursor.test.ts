import { describe, expect, it } from 'vitest';

import { createBoardModel } from '../adapters/board-model.ts';
import type { HexCoordinate, ScreenVector } from '../types.ts';
import { closestTile, stepCursor } from './cursor.ts';

const ORIGIN: HexCoordinate = { q: 0, r: 0 };
const UP = { x: 0, y: 1 };
const DOWN = { x: 0, y: -1 };
const LEFT = { x: -1, y: 0 };
const RIGHT = { x: 1, y: 0 };
const everywhere = () => true;
const degrees = (value: number) => (value * Math.PI) / 180;

function walk(from: HexCoordinate, directions: readonly ScreenVector[], azimuth = 0) {
  let current = from;
  return directions.map((direction) => {
    current = stepCursor(current, direction, azimuth, everywhere);
    return current;
  });
}

describe('stepCursor', () => {
  it.each([
    ['east', RIGHT, { q: 1, r: 0 }],
    ['west', LEFT, { q: -1, r: 0 }],
    ['north-east', { x: 1, y: 1 }, { q: 1, r: -1 }],
    ['north-west', { x: -1, y: 1 }, { q: 0, r: -1 }],
    ['south-west', { x: -1, y: -1 }, { q: -1, r: 1 }],
    ['south-east', { x: 1, y: -1 }, { q: 0, r: 1 }],
  ])('goes %s', (_, direction, expected) => {
    expect(stepCursor(ORIGIN, direction, 0, everywhere)).toEqual(expected);
  });

  it('goes straight up in a zigzag, and back down the same way', () => {
    const up = walk(ORIGIN, [UP, UP, UP, UP]);
    expect(up.at(-1)).toEqual({ q: 2, r: -4 });
    const down = walk({ q: 2, r: -4 }, [DOWN, DOWN, DOWN, DOWN]);
    expect(down.at(-1)).toEqual(ORIGIN);
    expect(down.slice(0, 3)).toEqual(up.slice(0, 3).reverse());
  });

  it.each([0, 60, 120, 180, 240, 300, -60, 420])(
    'leads back in the opposite direction with the camera at %i degrees',
    (azimuth) => {
      for (const [there, back] of [
        [UP, DOWN],
        [DOWN, UP],
        [LEFT, RIGHT],
        [RIGHT, LEFT],
      ] as const) {
        for (const start of [ORIGIN, { q: 3, r: -2 }, { q: -4, r: 1 }]) {
          const path = walk(start, [there, there, there, back, back, back], degrees(azimuth));
          expect(path.at(-1)).toEqual(start);
        }
      }
    },
  );

  it('follows the camera', () => {
    // Seen from the east, "up" is west.
    expect(stepCursor(ORIGIN, UP, degrees(90), everywhere)).toEqual({ q: -1, r: 0 });
    expect(stepCursor(ORIGIN, RIGHT, degrees(180), everywhere)).toEqual({ q: -1, r: 0 });
  });

  it('takes the other neighbour at an edge, and stays where there is none', () => {
    const only =
      (...tiles: HexCoordinate[]) =>
      ({ q, r }: HexCoordinate) =>
        tiles.some((each) => each.q === q && each.r === r);
    const northWest = { q: 0, r: -1 };
    expect(stepCursor(ORIGIN, UP, 0, only(northWest))).toEqual(northWest);
    expect(stepCursor(ORIGIN, UP, 0, only())).toEqual(ORIGIN);
    // Not sideways: that would be surprising.
    expect(stepCursor(ORIGIN, RIGHT, 0, only(northWest, { q: 1, r: -1 }))).toEqual(ORIGIN);
    expect(stepCursor(ORIGIN, { x: 0, y: 0 }, 0, everywhere)).toEqual(ORIGIN);
  });
});

describe('closestTile', () => {
  it('finds the tile at a point, or none on an empty board', () => {
    const view = { terrainId: 'grass', elevation: 0, traversable: true, movementCost: 1 };
    const model = createBoardModel({
      tiles: [
        { coordinate: { q: -3, r: 0 }, ...view },
        { coordinate: { q: 2, r: 1 }, ...view },
      ],
    });
    expect(closestTile(model, { x: 1, z: 1 })).toEqual({ q: 2, r: 1 });
    expect(closestTile(createBoardModel({ tiles: [] }), { x: 0, z: 0 })).toBeNull();
  });
});
