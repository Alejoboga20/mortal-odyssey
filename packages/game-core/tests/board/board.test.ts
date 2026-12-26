import { describe, expect, it } from 'vitest';

import {
  boundaryTiles,
  createDisconnectedFixture,
  createHexBoard,
  createIrregularFixture,
  createUniformFixture,
  createWeightedFixture,
  deserializeHexBoard,
  getHexTile,
  hasHexTile,
  hexBounds,
  hexDistance,
  hexesInRadius,
  isBoundaryTile,
  isWithinBounds,
  neighborTiles,
  serializeHexBoard,
  tileDistance,
  tilesInRadius,
  tilesOnLine,
  tilesOnRing,
  updateHexTiles,
  type HexTile,
} from '../../src/index.js';
import { keysOf } from './helpers.js';

const ORIGIN = { q: 0, r: 0 };

function tile(q: number, r: number, values: Partial<HexTile> = {}): HexTile {
  return {
    coordinate: { q, r },
    terrainId: 'grass',
    elevation: 0,
    traversable: true,
    movementCost: 1,
    ...values,
  };
}

const coordinatesOf = (tiles: readonly HexTile[]) => keysOf(tiles.map((item) => item.coordinate));

describe('creating a board', () => {
  it('looks up tiles, including negative coordinates', () => {
    const board = createHexBoard([
      tile(-3, 2, { terrainId: 'forest', elevation: 1.5 }),
      tile(4, 0),
    ]);
    expect(getHexTile(board, { q: -3, r: 2 })).toMatchObject({
      terrainId: 'forest',
      elevation: 1.5,
    });
    expect(hasHexTile(board, { q: 4, r: 0 })).toBe(true);
    expect(hasHexTile(board, ORIGIN)).toBe(false);
    expect(getHexTile(board, { q: 0.5, r: 0 })).toBeUndefined();
  });

  it('iterates in canonical order, whatever the input order', () => {
    const tiles = [tile(1, 1), tile(5, -2), tile(0, 1), tile(-1, 0)];
    const expected = ['5,-2', '-1,0', '0,1', '1,1'];
    expect([...createHexBoard(tiles).tiles.keys()]).toEqual(expected);
    expect([...createHexBoard(tiles.reverse()).tiles.keys()]).toEqual(expected);
  });

  it('does not keep references to its input', () => {
    const input = { ...tile(0, 0), coordinate: { q: 0, r: 0 } };
    const board = createHexBoard([input]);
    input.coordinate.q = 9;
    expect(getHexTile(board, ORIGIN)?.coordinate).toEqual(ORIGIN);
  });

  it('rejects duplicate coordinates', () => {
    expect(() => createHexBoard([tile(1, -1), tile(1, -1)])).toThrow('Duplicate tile at 1,-1');
  });

  it.each([
    ['a fractional coordinate', tile(0.5, 0)],
    ['a coordinate that is not a number', tile(NaN, 0)],
    ['a negative cost', tile(0, 0, { movementCost: -1 })],
    ['an infinite cost', tile(0, 0, { movementCost: Infinity })],
    ['a cost that is not a number', tile(0, 0, { movementCost: NaN })],
    ['an elevation that is not finite', tile(0, 0, { elevation: Infinity })],
    ['an empty terrain identifier', tile(0, 0, { terrainId: ' ' })],
  ])('rejects %s', (_, invalid) => {
    expect(() => createHexBoard([invalid])).toThrow(RangeError);
  });

  it('accepts a board without tiles', () => {
    const board = createHexBoard([]);
    expect(hexBounds(board)).toBeUndefined();
    expect(board.minimumMovementCost).toBe(0);
  });
});

describe('topology', () => {
  const board = createIrregularFixture();

  it('leaves out missing neighbours and keeps the direction order', () => {
    expect(coordinatesOf(neighborTiles(createUniformFixture(), { q: 3, r: 0 }))).toEqual([
      '3,-1',
      '2,0',
      '2,1',
    ]);
  });

  it('finds the boundary, including the edges of holes', () => {
    expect(hasHexTile(board, { q: -2, r: 1 })).toBe(false);
    expect(isBoundaryTile(board, { q: -3, r: 1 })).toBe(true);
    // Missing tiles are not part of the boundary.
    expect(isBoundaryTile(board, { q: -2, r: 1 })).toBe(false);

    const uniform = createUniformFixture();
    expect(isBoundaryTile(uniform, ORIGIN)).toBe(false);
    const boundary = boundaryTiles(uniform);
    expect(boundary).toHaveLength(18);
    expect(boundary.every(({ coordinate }) => hexDistance(coordinate, ORIGIN) === 3)).toBe(true);
  });

  it('measures bounds, which may contain missing tiles', () => {
    const bounds = hexBounds(board);
    expect(bounds).toEqual({ minQ: -5, maxQ: 1, minR: -2, maxR: 4 });
    expect(bounds && isWithinBounds(bounds, { q: -2, r: 1 })).toBe(true);
    expect(bounds && isWithinBounds(bounds, { q: 2, r: 1 })).toBe(false);
  });

  it('queries areas, rings and lines without the missing tiles', () => {
    const center = { q: -2, r: 1 };
    expect(tilesInRadius(board, center, 1)).toHaveLength(5);
    expect(tilesOnRing(board, center, 1)).toHaveLength(5);
    expect(coordinatesOf(tilesOnLine(board, { q: -4, r: 1 }, { q: 0, r: 1 }))).toEqual([
      '-4,1',
      '-3,1',
      '0,1',
    ]);
  });

  it('gives the same area whether it scans the board or the coordinates', () => {
    const center = { q: 1, r: 0 };
    for (const radius of [0, 1, 2, 3, 4, 50]) {
      const expected = [...board.tiles.values()].filter(
        ({ coordinate }) => hexDistance(coordinate, center) <= radius,
      );
      expect(tilesInRadius(board, center, radius)).toEqual(expected);
    }
    expect(() => tilesInRadius(board, center, -1)).toThrow(RangeError);
    expect(() => tilesInRadius(board, center, Infinity)).toThrow(RangeError);
  });

  it('measures the geometric distance between existing tiles only', () => {
    const islands = createDisconnectedFixture();
    expect(tileDistance(islands, ORIGIN, { q: 5, r: 0 })).toBe(5);
    expect(tileDistance(islands, ORIGIN, { q: 3, r: 0 })).toBeUndefined();
  });
});

describe('updating tiles', () => {
  it('returns a new board and leaves the old one as it was', () => {
    const before = createWeightedFixture();
    const after = updateHexTiles(before, [
      { coordinate: { q: 3, r: 0 }, terrainId: 'coast', movementCost: 0.5 },
      { coordinate: { q: 3, r: 0 }, elevation: 1 },
    ]);
    expect(getHexTile(after, { q: 3, r: 0 })).toEqual(
      tile(3, 0, { terrainId: 'coast', movementCost: 0.5, elevation: 1 }),
    );
    expect(getHexTile(before, { q: 3, r: 0 })).toMatchObject({ terrainId: 'mountain' });
    expect(after.minimumMovementCost).toBe(0.5);
    expect(before.minimumMovementCost).toBe(1);
    expect([...after.tiles.keys()]).toEqual([...before.tiles.keys()]);
    // Unchanged tiles are shared, not copied.
    expect(getHexTile(after, ORIGIN)).toBe(getHexTile(before, ORIGIN));
  });

  it('rejects missing tiles and invalid values', () => {
    const board = createUniformFixture();
    expect(() => updateHexTiles(board, [{ coordinate: { q: 9, r: 9 } }])).toThrow(
      'Cannot update 9,9: there is no tile',
    );
    expect(() => updateHexTiles(board, [{ coordinate: ORIGIN, movementCost: -1 }])).toThrow(
      RangeError,
    );
  });
});

describe('serialization', () => {
  it('restores the same board from JSON', () => {
    const board = createIrregularFixture();
    const data = serializeHexBoard(board);
    const parsed: unknown = JSON.parse(JSON.stringify(data));
    expect(parsed).toEqual(data);
    expect(deserializeHexBoard(parsed)).toEqual(board);
  });

  it('gives the same text for the same tiles in another order', () => {
    const tiles = hexesInRadius(ORIGIN, 2).map(({ q, r }) => tile(q, r));
    const text = JSON.stringify(serializeHexBoard(createHexBoard(tiles)));
    expect(JSON.stringify(serializeHexBoard(createHexBoard(tiles.reverse())))).toBe(text);
  });

  it.each([
    ['nothing', null],
    ['a list', []],
    ['no tiles', { version: 1 }],
    ['another version', { version: 2, tiles: [] }],
    ['a tile that is not an object', { version: 1, tiles: [null] }],
    ['a tile without a coordinate', { version: 1, tiles: [{ terrainId: 'grass' }] }],
    ['a text coordinate', { version: 1, tiles: [{ ...tile(0, 0), coordinate: { q: '0', r: 0 } }] }],
    ['a text cost', { version: 1, tiles: [{ ...tile(0, 0), movementCost: '1' }] }],
    ['a numeric terrain', { version: 1, tiles: [{ ...tile(0, 0), terrainId: 3 }] }],
    ['a missing flag', { version: 1, tiles: [{ ...tile(0, 0), traversable: undefined }] }],
    ['duplicates', { version: 1, tiles: [tile(0, 0), tile(0, 0)] }],
  ])('rejects %s', (_, data) => {
    expect(() => deserializeHexBoard(data)).toThrow(RangeError);
  });

  it('drops unknown fields', () => {
    const data = { version: 1, tiles: [{ ...tile(0, 0), secret: 'treasure' }] };
    expect(getHexTile(deserializeHexBoard(data), ORIGIN)).toEqual(tile(0, 0));
  });
});
