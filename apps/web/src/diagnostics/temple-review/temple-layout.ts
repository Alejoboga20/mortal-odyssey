import { hexesInRadius, hexKey, type HexCoordinate } from '@mortal-odyssey/game-core';

/*
 * What the temple review shows. Placement is written down for this fixture and decides nothing about
 * the game: it has no settlement, construction or gods.
 */

export const SOLDIER = 'character-soldier';
export const SOLDIER_ITEMS = [
  ['socket_hand_r', 'weapon-hoplite-spear'],
  ['socket_hand_l', 'shield-round-bronze'],
  ['socket_head', 'helmet-corinthian'],
] as const;

export const TEMPLES = [
  'building-temple-base',
  'building-temple-zeus',
  'building-temple-ares',
  'building-temple-unfinished',
] as const;
export type TempleId = (typeof TEMPLES)[number];

/** `comparison` shows three temples at once, the others one of them in the middle. */
export const LAYOUTS = ['single', 'comparison'] as const;
export type Layout = (typeof LAYOUTS)[number];

/** As the soldier in the art review: one scale for everything that stands on this board. */
export const BOARD_SCALE = 0.62;
/**
 * A temple looks at an edge of its tile, where the next tile begins: only that way it fits on one.
 * Seen from above, in radians. Provisional, like the footprint of one tile.
 */
export const FACING = Math.PI / 6;
export const CENTRE: HexCoordinate = { q: 0, r: 0 };
/** Where the entrance of the temple in the middle leads. */
export const SOLDIER_TILE: HexCoordinate = { q: 0, r: 1 };

export interface TemplePlacement {
  readonly coordinate: HexCoordinate;
  readonly assetId: TempleId;
}

export function templePlacements(layout: Layout, chosen: TempleId): readonly TemplePlacement[] {
  if (layout === 'single') return [{ coordinate: CENTRE, assetId: chosen }];
  return [
    { coordinate: { q: -2, r: 0 }, assetId: 'building-temple-zeus' },
    { coordinate: CENTRE, assetId: 'building-temple-base' },
    { coordinate: { q: 2, r: 0 }, assetId: 'building-temple-ares' },
  ];
}

const PATH_TILE = 'terrain-plains-001';
const OPEN = ['terrain-plains-002', 'terrain-plains-004'] as const;
export const TILE_IDS = [PATH_TILE, ...OPEN] as const;

export interface TilePlacement {
  readonly coordinate: HexCoordinate;
  readonly assetId: (typeof TILE_IDS)[number];
  /** Sixths of a full turn, counter-clockwise seen from above. */
  readonly turns: number;
}

/** Meadow, and a path from west to east that passes in front of the entrances. */
export const TILES: readonly TilePlacement[] = hexesInRadius(CENTRE, 2).map((coordinate) =>
  coordinate.r === SOLDIER_TILE.r
    ? { coordinate, assetId: PATH_TILE, turns: (coordinate.q & 1) * 3 }
    : {
        coordinate,
        assetId: OPEN[(((coordinate.q + coordinate.r * 2) % 3) + 3) % 3 === 0 ? 0 : 1],
        turns: (((coordinate.q * 2 + coordinate.r * 3) % 6) + 6) % 6,
      },
);

/** Under a building, a tile is drawn without the node of its plants and stones. */
export const isBuiltOn = (coordinate: HexCoordinate, temples: readonly TemplePlacement[]) =>
  temples.some((temple) => hexKey(temple.coordinate) === hexKey(coordinate));

export const reviewAssetIds: readonly string[] = [
  SOLDIER,
  ...SOLDIER_ITEMS.map(([, id]) => id),
  ...TILE_IDS,
  ...TEMPLES,
];
