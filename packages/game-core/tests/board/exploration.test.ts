import { describe, expect, it } from 'vitest';

import {
  createExploration,
  createHexBoard,
  createUniformFixture,
  createWeightedFixture,
  deserializeExploration,
  discoverRadius,
  discoverTiles,
  explorationStatus,
  findPath,
  getHexTile,
  hexesInRadius,
  mergeExplorations,
  setVisibleTiles,
  toExploredHexBoardView,
  toHexBoardView,
  type HexBoardView,
} from '../../src/index.js';

const ORIGIN = { q: 0, r: 0 };
const EAST = { q: 1, r: 0 };
const board = createUniformFixture();

describe('exploration state', () => {
  it('starts unknown', () => {
    const exploration = createExploration();
    for (const { coordinate } of board.tiles.values()) {
      expect(explorationStatus(exploration, coordinate)).toBe('unknown');
    }
  });

  it('discovers tiles without changing the previous state', () => {
    const before = createExploration();
    const after = discoverTiles(before, board, [ORIGIN]);
    expect(explorationStatus(after, ORIGIN)).toBe('discovered');
    expect(explorationStatus(after, EAST)).toBe('unknown');
    expect(before).toEqual({});
  });

  it('discovers an area and ignores what is outside the board', () => {
    const edge = { q: 3, r: 0 };
    expect(Object.keys(discoverRadius(createExploration(), board, ORIGIN, 1))).toHaveLength(7);
    expect(Object.keys(discoverRadius(createExploration(), board, edge, 1))).toHaveLength(4);
    expect(discoverTiles(createExploration(), board, [{ q: 9, r: 9 }])).toEqual({});
  });

  it('does not hide visible tiles when they are discovered again', () => {
    const visible = setVisibleTiles(createExploration(), board, [ORIGIN]);
    expect(explorationStatus(discoverTiles(visible, board, [ORIGIN]), ORIGIN)).toBe('visible');
  });

  it('turns tiles that are no longer visible into discovered ones', () => {
    let exploration = discoverTiles(createExploration(), board, [{ q: -3, r: 0 }]);
    exploration = setVisibleTiles(exploration, board, hexesInRadius(ORIGIN, 1));
    exploration = setVisibleTiles(exploration, board, [EAST, { q: 2, r: 0 }, { q: 9, r: 9 }]);
    expect(explorationStatus(exploration, EAST)).toBe('visible');
    expect(explorationStatus(exploration, { q: 2, r: 0 })).toBe('visible');
    expect(explorationStatus(exploration, ORIGIN)).toBe('discovered');
    expect(explorationStatus(exploration, { q: -3, r: 0 })).toBe('discovered');
    expect(Object.keys(exploration)).toHaveLength(9);
  });

  it('combines observers in any order', () => {
    const first = setVisibleTiles(createExploration(), board, [ORIGIN]);
    const second = discoverTiles(createExploration(), board, [ORIGIN, EAST]);
    const expected = { '0,0': 'visible', '1,0': 'discovered' };
    expect(mergeExplorations([first, second])).toEqual(expected);
    expect(mergeExplorations([second, first])).toEqual(expected);
    expect(mergeExplorations([])).toEqual({});
  });

  it('survives JSON and rejects invalid data', () => {
    const exploration = setVisibleTiles(createExploration(), board, hexesInRadius(ORIGIN, 1));
    const parsed: unknown = JSON.parse(JSON.stringify(exploration));
    expect(deserializeExploration(parsed)).toEqual(exploration);
    for (const text of [
      'null',
      '[]',
      '{"x":"visible"}',
      '{"0,0":"unknown"}',
      '{"__proto__":"visible"}',
    ]) {
      expect(() => deserializeExploration(JSON.parse(text))).toThrow(RangeError);
    }
  });
});

describe('board views', () => {
  it('projects the whole board as plain data', () => {
    const view = toHexBoardView(board);
    expect(view.tiles).toHaveLength(board.tiles.size);
    expect(JSON.parse(JSON.stringify(view))).toEqual(view);
    expect(view.tiles.find(({ coordinate }) => coordinate.q === 1 && coordinate.r === 0)).toEqual({
      coordinate: EAST,
      terrainId: 'grass',
      elevation: 0,
      traversable: true,
      movementCost: 1,
    });
  });

  it('leaves out unknown tiles and any field that is not in the contract', () => {
    const hidden = { ...getHexTile(board, ORIGIN), secret: 'treasure' };
    const leaky = { ...board, tiles: new Map(board.tiles).set('0,0', hidden as never) };
    let exploration = discoverTiles(createExploration(), board, [EAST]);
    exploration = setVisibleTiles(exploration, board, [ORIGIN]);

    const view: HexBoardView = toExploredHexBoardView(leaky, exploration);
    const grass = { terrainId: 'grass', elevation: 0, traversable: true, movementCost: 1 };
    expect(view).toEqual({
      tiles: [
        { coordinate: ORIGIN, ...grass, explorationStatus: 'visible' },
        { coordinate: EAST, ...grass, explorationStatus: 'discovered' },
      ],
    });
    expect(toExploredHexBoardView(board, createExploration())).toEqual({ tiles: [] });
  });

  it('can be turned into a board, to plan routes with what is known', () => {
    const world = createWeightedFixture();
    const [start, target] = [
      { q: 2, r: 3 },
      { q: 4, r: 3 },
    ];
    const known = discoverTiles(createExploration(), world, [start, { q: 3, r: 3 }, target]);
    const knownBoard = createHexBoard(toExploredHexBoardView(world, known).tiles);
    expect(findPath(world, start, target)).toMatchObject({ cost: 4 });
    // The cheaper forest is still unknown.
    expect(findPath(knownBoard, start, target)).toMatchObject({ cost: 6 });
  });
});
