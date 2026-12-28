import { hexesInRadius, hexKey, type HexCoordinate } from '@mortal-odyssey/game-core';

/*
 * What the review scene shows. Identifiers of assets are only named here. Placement is written
 * down, not random: cosmetic variation comes from the seeds of the generators, and nothing here
 * draws from the game's random numbers.
 */

export const SOLDIER = 'character-soldier';
export const HELMET = 'helmet-corinthian';
export const SHIELD = 'shield-round-bronze';
export const AMPHORA = 'item-amphora';
export const PRIMARY_ITEMS = ['weapon-bronze-xiphos', 'weapon-hoplite-spear', 'none'] as const;
export type PrimaryItem = (typeof PRIMARY_ITEMS)[number];

export const CLIPS = ['idle', 'walk', 'melee-attack', 'melee-thrust'] as const;
export type ClipName = (typeof CLIPS)[number];

/** The attack that shows an item best. Presentation of this page, not a rule of the game. */
export const ATTACKS: Readonly<Record<PrimaryItem, ClipName | null>> = {
  'weapon-bronze-xiphos': 'melee-attack',
  'weapon-hoplite-spear': 'melee-thrust',
  none: null,
};

const OPEN = ['terrain-plains-002', 'terrain-plains-004'] as const;
/** Edges that a path crosses, before turning the tile. As `parameters.path` in the registry. */
export const TILE_PATHS: Readonly<Record<string, readonly number[]>> = {
  'terrain-plains-001': [0, 3],
  [OPEN[0]]: [],
  [OPEN[1]]: [],
  'terrain-plains-003': [0, 2],
};

export interface TilePlacement {
  readonly coordinate: HexCoordinate;
  readonly assetId: string;
  /** Sixths of a full turn, counter-clockwise seen from above. */
  readonly turns: number;
}

/** From the west, past the soldier, then north-west and off the board. */
const PATH: readonly TilePlacement[] = [
  { coordinate: { q: -2, r: 0 }, assetId: 'terrain-plains-001', turns: 0 },
  { coordinate: { q: -1, r: 0 }, assetId: 'terrain-plains-001', turns: 3 },
  { coordinate: { q: 0, r: 0 }, assetId: 'terrain-plains-001', turns: 0 },
  // From the west (3) to the north-east (1).
  { coordinate: { q: 1, r: 0 }, assetId: 'terrain-plains-003', turns: 1 },
  { coordinate: { q: 2, r: -1 }, assetId: 'terrain-plains-001', turns: 1 },
];

export const TILES: readonly TilePlacement[] = hexesInRadius({ q: 0, r: 0 }, 2).map(
  (coordinate) =>
    PATH.find((tile) => hexKey(tile.coordinate) === hexKey(coordinate)) ?? {
      coordinate,
      assetId: OPEN[(((coordinate.q + coordinate.r * 2) % 3) + 3) % 3 === 0 ? 0 : 1],
      // Any fixed mixture will do: it only keeps equal tiles from looking alike.
      turns: (((coordinate.q * 2 + coordinate.r * 3) % 6) + 6) % 6,
    },
);

/**
 * Size of a character on the exploration board relative to its real size. A choice of this
 * context, not a correction of the model: see "Scale" in docs/art-direction/ART_FOUNDATION.md.
 */
export const TOKEN_SCALE = 0.62;
/** An item that stands on the board as a prop is enlarged to stay recognizable. */
export const PROP_SCALE = 0.7;
export const AMPHORA_TILE: HexCoordinate = { q: 0, r: 1 };
/** Next to the middle of its tile, in units of the tile radius. */
export const AMPHORA_OFFSET = { x: 0.1, z: -0.05 } as const;

export const reviewAssetIds: readonly string[] = [
  SOLDIER,
  HELMET,
  SHIELD,
  AMPHORA,
  ...PRIMARY_ITEMS.filter((id) => id !== 'none'),
  ...Object.keys(TILE_PATHS),
];
