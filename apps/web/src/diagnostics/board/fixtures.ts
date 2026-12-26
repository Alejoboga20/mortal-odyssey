import type {
  ExplorationStatus,
  HexBoardView,
  HexCoordinate,
  HexTileView,
  ReachableTileView,
  TileExplorationView,
} from '../../features/board-rendering/index.ts';

/*
 * Boards written down by hand, together with paths, reachable tiles and exploration. Nothing here
 * is calculated by rules, and none of it is a map of the game. Replace this file's content with
 * results of game-core once they exist.
 */

export interface BoardFixture {
  readonly id: string;
  readonly name: string;
  readonly board: HexBoardView;
  readonly path: readonly HexCoordinate[];
  /** Cost up to each tile of the path. */
  readonly pathCosts: readonly number[];
  readonly reachable: readonly ReachableTileView[];
  readonly blocked: readonly HexCoordinate[];
  readonly markers: readonly HexCoordinate[];
  /** Undefined when the fixture does not describe exploration. */
  readonly exploration: readonly TileExplorationView[] | undefined;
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

type TileProperties = Omit<HexTileView, 'coordinate'>;
const TILES: Readonly<Record<string, TileProperties>> = {
  g: { terrainId: 'grass', elevation: 0, traversable: true, movementCost: 1 },
  f: { terrainId: 'forest', elevation: 0, traversable: true, movementCost: 2 },
  c: { terrainId: 'coast', elevation: 0, traversable: true, movementCost: 1 },
  w: { terrainId: 'water', elevation: 0, traversable: false, movementCost: 1 },
  m: { terrainId: 'mountain', elevation: 1, traversable: false, movementCost: 3 },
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

const EXPLORATION: Readonly<Record<string, ExplorationStatus>> = {
  v: 'visible',
  d: 'discovered',
};

const readTerrain = (rows: readonly string[], origin: Origin): HexBoardView => ({
  tiles: readDrawing(rows, origin, (character, coordinate) => ({
    coordinate,
    ...properties(character),
  })),
});
const readExploration = (rows: readonly string[], origin: Origin): TileExplorationView[] =>
  readDrawing(rows, origin, (character, coordinate) => ({
    coordinate,
    status: EXPLORATION[character] ?? 'unknown',
  }));

/** Digits are costs, `x` is blocked. */
function readReach(rows: readonly string[], origin: Origin) {
  const all = readDrawing(rows, origin, (character, coordinate) => ({ character, coordinate }));
  return {
    reachable: all
      .filter(({ character }) => character !== 'x')
      .map(({ character, coordinate }) => ({ coordinate, cost: Number(character) })),
    blocked: all.filter(({ character }) => character === 'x').map(({ coordinate }) => coordinate),
  };
}

const MIXED_ORIGIN: Origin = { firstRow: -4, zeroColumn: 4 };

/** Radius 4, every kind of terrain, and data for every overlay. */
const mixed: BoardFixture = {
  id: 'mixed',
  name: 'Radius 4, mixed terrain',
  board: readTerrain(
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
    MIXED_ORIGIN,
  ),
  path: [
    { q: 0, r: 0 },
    { q: 1, r: -1 },
    { q: 2, r: -2 },
    { q: 2, r: -3 },
    { q: 2, r: -4 },
  ],
  pathCosts: [0, 1, 3, 5, 7],
  ...readReach(
    [
      '.........',
      '.........',
      '..3233x..',
      '.32113...',
      'x321.12..',
      '.x21123..',
      '..x2223..',
      '..x333...',
      '.........',
    ],
    MIXED_ORIGIN,
  ),
  markers: [
    { q: -4, r: 4 },
    { q: 4, r: 0 },
  ],
  exploration: readExploration(
    [
      '..uuuuu..',
      '.uuuuuu..',
      '.ddddduu.',
      'dddvvddu.',
      'ddvvvvddu',
      'ddvvvvdd.',
      '.ddvvddd.',
      '.dddddu..',
      '..uuuuu..',
    ],
    MIXED_ORIGIN,
  ),
};

const IRREGULAR_ORIGIN: Origin = { firstRow: -7, zeroColumn: 12 };

/** An irregular outline with holes and an island. */
const irregular: BoardFixture = {
  id: 'irregular',
  name: 'Large, irregular',
  board: readTerrain(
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
    IRREGULAR_ORIGIN,
  ),
  path: [],
  pathCosts: [],
  reachable: [],
  blocked: [],
  markers: [],
  exploration: undefined,
};

const TERRACES = ['.0112233.', '001123344', '-01122334', '--0112233', '.--01122.'];

/** Grass at heights from -1 to 4, with a path across every step. */
const terraces: BoardFixture = {
  id: 'terraces',
  name: 'Elevation steps',
  board: {
    tiles: readDrawing(TERRACES, { firstRow: -2, zeroColumn: 4 }, (character, coordinate) => ({
      coordinate,
      ...properties('g'),
      elevation: character === '-' ? -1 : Number(character),
    })),
  },
  path: Array.from({ length: 9 }, (_, index) => ({ q: index - 4, r: 0 })),
  pathCosts: Array.from({ length: 9 }, (_, index) => index),
  reachable: [],
  blocked: [],
  markers: [],
  exploration: undefined,
};

const STRESS_RADIUS = 18;
const STRESS_PATTERN = 'gfgcgmgw';

/** 1027 tiles in a repeating pattern, to measure rendering. */
const stress: BoardFixture = {
  id: 'stress',
  name: 'Stress test, radius 18',
  board: {
    tiles: Array.from({ length: 2 * STRESS_RADIUS + 1 }, (_, row) => {
      const r = row - STRESS_RADIUS;
      const first = Math.max(-STRESS_RADIUS, -STRESS_RADIUS - r);
      const last = Math.min(STRESS_RADIUS, STRESS_RADIUS - r);
      return Array.from({ length: last - first + 1 }, (_each, column) => {
        const pattern = STRESS_PATTERN[(column + row * 3) % STRESS_PATTERN.length] ?? 'g';
        return { coordinate: { q: first + column, r }, ...properties(pattern) };
      });
    }).flat(),
  },
  path: [],
  pathCosts: [],
  reachable: [],
  blocked: [],
  markers: [],
  exploration: undefined,
};

export const BOARD_FIXTURES = [mixed, irregular, terraces, stress] as const;
export const DEFAULT_FIXTURE: BoardFixture = mixed;
