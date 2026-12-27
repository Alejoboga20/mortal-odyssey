import {
  createHexBoard,
  hexesInRadius,
  type HexBoard,
  type HexCoordinate,
  type HexTile,
} from '@mortal-odyssey/game-core';

import type { CharacterId } from './party.ts';

/*
 * TECHNICAL FIXTURES. Boards of game-core, written down as drawings. Paths, reachable tiles and
 * exploration are not part of them: the engine calculates those. None of them is a map of the game.
 */

/** Puts a model of the asset registry on a tile. */
export interface ModelPlacement {
  /** Of the asset, in `public/assets/manifest.json`. */
  readonly assetId: string;
  readonly coordinate: HexCoordinate;
  /** Around the vertical axis, counter-clockwise seen from above. */
  readonly degrees: number;
  readonly scale: number;
}

export interface BoardFixture {
  readonly id: string;
  readonly name: string;
  readonly board: HexBoard;
  readonly start: Readonly<Record<CharacterId, HexCoordinate>>;
  readonly models: readonly ModelPlacement[];
}

/**
 * Drawings have one character per tile and `.` for none. Rows go south, and every other one is
 * half a tile further east: those whose `r` is odd.
 */
interface Origin {
  /** `r` of the first row. */
  readonly firstRow: number;
  /** Column that contains coordinate (0, 0). */
  readonly zeroColumn: number;
}

function readDrawing<T>(
  rows: readonly string[],
  { firstRow, zeroColumn }: Origin,
  read: (character: string, coordinate: HexCoordinate) => T,
): T[] {
  return rows.flatMap((row, index) => {
    const r = firstRow + index;
    return [...row].flatMap((character, column) =>
      character === '.' ? [] : [read(character, { q: column - zeroColumn - Math.floor(r / 2), r })],
    );
  });
}

type TileProperties = Omit<HexTile, 'coordinate'>;
/** Diagnostic values. They say nothing about the terrain, costs or traversal of the game. */
const TILES: Readonly<Record<string, TileProperties>> = {
  g: { terrainId: 'grass', elevation: 0, traversable: true, movementCost: 1 },
  f: { terrainId: 'forest', elevation: 0, traversable: true, movementCost: 2 },
  c: { terrainId: 'coast', elevation: 0, traversable: true, movementCost: 1 },
  w: { terrainId: 'water', elevation: 0, traversable: false, movementCost: 1 },
  m: { terrainId: 'mountain', elevation: 1, traversable: false, movementCost: 3 },
  // Grass that cannot be entered, for the 3D models.
  x: { terrainId: 'grass', elevation: 0, traversable: false, movementCost: 1 },
  // Capitals are one step higher.
  G: { terrainId: 'grass', elevation: 1, traversable: true, movementCost: 1 },
  F: { terrainId: 'forest', elevation: 1, traversable: true, movementCost: 2 },
  M: { terrainId: 'mountain', elevation: 2, traversable: false, movementCost: 3 },
};

function properties(character: string): TileProperties {
  const tile = TILES[character];
  if (!tile) throw new Error(`Unknown tile "${character}" in a board fixture`);
  return tile;
}

function readBoard(rows: readonly string[], origin: Origin): HexBoard {
  return createHexBoard(
    readDrawing(rows, origin, (character, coordinate) => ({
      coordinate,
      ...properties(character),
    })),
  );
}

const START_IN_THE_MIDDLE: BoardFixture['start'] = {
  'character-1': { q: 0, r: 0 },
  'character-2': { q: 1, r: 0 },
  'character-3': { q: 0, r: 1 },
  'character-4': { q: 0, r: -1 },
};

/** Water at the only place where opening one tile connects both banks of `integration`. */
export const CROSSING: HexCoordinate = { q: 1, r: 0 };

/**
 * An irregular outline with a hole. A forest that is slower to cross than to walk around, a hill,
 * and a river that separates the east until `CROSSING` can be entered.
 */
const integration: BoardFixture = {
  id: 'integration',
  name: 'Integration, two banks',
  board: readBoard(
    [
      '...gffmMG....',
      '..ggfffmGGg..',
      '.gGGxffwGggg.',
      '.ggGggfwggfg.',
      'gggx.ggwgffgg',
      '.gggggcwcggx.',
      '.ccgxccwccgg.',
      '..wccwwwwcc..',
      '...wwww.ww...',
    ],
    { firstRow: -4, zeroColumn: 6 },
  ),
  start: {
    'character-1': { q: 0, r: 0 },
    'character-2': { q: -1, r: 0 },
    'character-3': { q: -1, r: 1 },
    'character-4': { q: 0, r: -1 },
  },
  models: [
    { assetId: 'column-test', coordinate: { q: -3, r: 0 }, degrees: 0, scale: 0.5 },
    { assetId: 'column-test', coordinate: { q: -1, r: -2 }, degrees: 30, scale: 0.4 },
    { assetId: 'column-test', coordinate: { q: 5, r: 1 }, degrees: 0, scale: 0.5 },
    { assetId: 'geometry-test', coordinate: { q: -3, r: 2 }, degrees: 90, scale: 0.6 },
  ],
};

/** Radius 4, every kind of terrain. */
const mixed: BoardFixture = {
  id: 'mixed',
  name: 'Radius 4, mixed terrain',
  board: readBoard(
    [
      '..ggfFM..',
      '.ggffMM..',
      '.gggfFMg.',
      'ccgggfFg.',
      'wccggggfg',
      'wwccgggg.',
      '.wwccggf.',
      '.wwccgf..',
      '..wwccg..',
    ],
    { firstRow: -4, zeroColumn: 4 },
  ),
  start: START_IN_THE_MIDDLE,
  models: [],
};

/** An irregular outline with holes and an island. */
const irregular: BoardFixture = {
  id: 'irregular',
  name: 'Large, irregular',
  board: readBoard(
    [
      '......ggffFF............',
      '....gggffFFMMM..........',
      '...ggggffFMMMMFF...ww...',
      '..cggggggfFFMMFfg.wccw..',
      '.wccgg...ggfffffgggcgcw.',
      'wwccgg....ggggfgggggccw.',
      '.wwccgg...ggggggggggcww.',
      '..wwccggggggggGGGggccw..',
      '...wwccgggggfGGMGGgcww..',
      '....wwwcggggffGGGgggcw..',
      '......wwccgggffggggccw..',
      '........wwccggggg..cw...',
      '..gg......wwccggg.......',
      '.gfFg........wccgg......',
      '..gg...........cc.......',
    ],
    { firstRow: -7, zeroColumn: 12 },
  ),
  start: START_IN_THE_MIDDLE,
  models: [],
};

const TERRACES = ['.0112233.', '001123344', '-01122334', '--0112233', '.--01122.'];

/** Grass at heights from -1 to 4. */
const terraces: BoardFixture = {
  id: 'terraces',
  name: 'Elevation steps',
  board: createHexBoard(
    readDrawing(TERRACES, { firstRow: -2, zeroColumn: 4 }, (character, coordinate) => ({
      coordinate,
      ...properties('g'),
      elevation: character === '-' ? -1 : Number(character),
    })),
  ),
  start: START_IN_THE_MIDDLE,
  models: [],
};

const STRESS_RADIUS = 18;
const STRESS_PATTERN = 'gfgcgmgw';

/** 1027 tiles in a repeating pattern, to measure rendering. */
const stress: BoardFixture = {
  id: 'stress',
  name: 'Stress test, radius 18',
  board: createHexBoard(
    hexesInRadius({ q: 0, r: 0 }, STRESS_RADIUS).map((coordinate) => {
      const { q, r } = coordinate;
      const column = q + STRESS_RADIUS + Math.min(0, r);
      const pattern = STRESS_PATTERN[(column + (r + STRESS_RADIUS) * 3) % STRESS_PATTERN.length];
      return { coordinate, ...properties(pattern ?? 'g') };
    }),
  ),
  start: START_IN_THE_MIDDLE,
  models: [],
};

export const BOARD_FIXTURES = [integration, mixed, irregular, terraces, stress] as const;
export const DEFAULT_FIXTURE: BoardFixture = integration;
