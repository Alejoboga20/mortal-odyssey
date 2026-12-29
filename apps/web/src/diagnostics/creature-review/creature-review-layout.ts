import { hexesInRadius, hexToWorld, type HexCoordinate } from '@mortal-odyssey/game-core';

import { HELMET, SHIELD, SOLDIER, TILE_PATHS } from '../art-review/review-layout.ts';

/*
 * What the creature review shows. Tiles, their placement and the size on the board are those of the art
 * review, so that both can be compared. Arrangements are places to look at, not rules about who stands where.
 */

export const MINOTAUR = 'creature-minotaur';
export const AXE = 'weapon-minotaur-axe';
export const XIPHOS = 'weapon-bronze-xiphos';

export const CLIPS = ['idle', 'walk', 'melee-attack', 'receive-hit', 'charge-ready'] as const;
export type ClipName = (typeof CLIPS)[number];

/** What the soldiers carry, by socket. */
export const SOLDIER_EQUIPMENT = {
  socket_hand_r: XIPHOS,
  socket_hand_l: SHIELD,
  socket_head: HELMET,
} as const;

export interface Placement {
  readonly coordinate: HexCoordinate;
  /** Radians around the vertical axis. 0 looks at the viewer. */
  readonly turn: number;
}

const CENTRE: HexCoordinate = { q: 0, r: 0 };
const towards = (from: HexCoordinate, to: HexCoordinate) => {
  const [a, b] = [hexToWorld(from, 1), hexToWorld(to, 1)];
  return Math.atan2(b.x - a.x, b.z - a.z);
};

export const ARRANGEMENTS = ['side by side', 'face to face', 'surrounded'] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

const OPPONENT: HexCoordinate = { q: 0, r: 1 };
export const SCENES: Readonly<
  Record<Arrangement, { minotaurTurn: number; soldiers: readonly Placement[] }>
> = {
  'side by side': { minotaurTurn: 0, soldiers: [{ coordinate: { q: 1, r: 0 }, turn: 0 }] },
  'face to face': {
    minotaurTurn: towards(CENTRE, OPPONENT),
    soldiers: [{ coordinate: OPPONENT, turn: towards(OPPONENT, CENTRE) }],
  },
  surrounded: {
    minotaurTurn: 0,
    soldiers: hexesInRadius(CENTRE, 1)
      .filter(({ q, r }) => q !== 0 || r !== 0)
      .map((coordinate) => ({ coordinate, turn: towards(coordinate, CENTRE) })),
  },
};

export const NEIGHBOURS = SCENES.surrounded.soldiers.map(({ coordinate }) => coordinate);

export const reviewAssetIds: readonly string[] = [
  MINOTAUR,
  AXE,
  SOLDIER,
  ...Object.values(SOLDIER_EQUIPMENT),
  ...Object.keys(TILE_PATHS),
];
