import {
  createExploration,
  createHexBoard,
  discoverRadius,
  hexesInRadius,
  hexKey,
  setVisibleTiles,
  type ExplorationState,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';

import type { MemberId, PartySize } from './figures.ts';
import { membersOf } from './figures.ts';
import { at, layRoad, openTile, type FigurePlacement, type PropPlacement } from './placement.ts';

/*
 * The exploration board of GR-09. A road comes in from the west over open meadow, passes the temple and
 * disappears in the wood where the Minotaur waits. A fixture to judge pictures, not a map of the game.
 * Costs and sight are diagnostic.
 */

const RADIUS = 4;
const CENTRE = at(0, 0);
export const TEMPLE_TILE = at(0, -1);
/** Its entrance looks south-east, at the edge towards the road. */
export const TEMPLE_TURN = 30;

const ROAD = [
  at(-4, 2),
  at(-3, 2),
  at(-2, 2),
  at(-1, 1),
  at(0, 0),
  at(1, 0),
  at(2, -1),
  at(3, -2),
  at(4, -3),
];

/** The wood behind the temple and around the end of the road, and a grove in the south. */
const FOREST = [
  at(-2, -1),
  at(-1, -2),
  at(0, -2),
  at(0, -3),
  at(1, -3),
  at(1, -2),
  at(2, -3),
  at(2, -2),
  at(3, -3),
  at(3, -4),
  at(4, -4),
  at(3, -2),
  at(4, -3),
  at(4, -1),
  at(0, 3),
  at(1, 2),
  at(-1, 3),
  at(2, 1),
];
const forestKeys = new Set(FOREST.map(hexKey));
export const isForest = (coordinate: HexCoordinate) => forestKeys.has(hexKey(coordinate));

const road = new Map(
  layRoad(at(-5, 2), ROAD, at(5, -4), isForest).map((tile) => [hexKey(tile.coordinate), tile]),
);
export const TILES = hexesInRadius(CENTRE, RADIUS).map(
  (coordinate) => road.get(hexKey(coordinate)) ?? openTile(coordinate, isForest(coordinate)),
);

/** The temple is added by the scene, because the panel exchanges it. */
export const PROPS: readonly PropPlacement[] = [
  // Two cypresses beside the way to the entrance, as in front of a sanctuary.
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(1, -1),
    offset: [-0.5, 0.4],
    scaleOf: 'tree',
    size: 1,
    turn: 0,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(-1, 0),
    offset: [0.5, 0.28],
    scaleOf: 'tree',
    size: 0.92,
    turn: 130,
  },
  // Offerings beside the entrance.
  {
    assetId: 'item-amphora',
    coordinate: at(1, -1),
    offset: [-0.18, 0.5],
    scaleOf: 'prop',
    size: 0.85,
  },
  {
    assetId: 'item-amphora',
    coordinate: at(1, -1),
    offset: [0.04, 0.58],
    scaleOf: 'prop',
    size: 0.62,
    turn: 70,
  },
  // Old olives alone in the meadow.
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(-3, 1),
    offset: [0.1, -0.3],
    scaleOf: 'tree',
    size: 1.25,
    turn: 0,
  },
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(1, 1),
    offset: [0.35, -0.25],
    scaleOf: 'tree',
    size: 1.1,
    turn: 200,
  },
  // Single trees where the wood thins out into the plains.
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(-1, -1),
    offset: [-0.35, -0.45],
    scaleOf: 'tree',
    size: 1.05,
    turn: 80,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(-1, -1),
    offset: [0.1, -0.62],
    scaleOf: 'tree',
    size: 0.9,
    turn: 20,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(-2, -2),
    offset: [0.45, 0.2],
    scaleOf: 'tree',
    size: 0.95,
    turn: 60,
  },
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(-2, -2),
    offset: [0.05, 0.5],
    scaleOf: 'tree',
    size: 0.95,
    turn: 310,
  },
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(2, -4),
    offset: [0.2, 0.4],
    scaleOf: 'tree',
    size: 1.1,
    turn: 140,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(2, -4),
    offset: [-0.35, 0.1],
    scaleOf: 'tree',
    size: 1,
    turn: 10,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(3, -1),
    offset: [0.62, -0.2],
    scaleOf: 'tree',
    size: 0.9,
    turn: 75,
  },
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(2, 2),
    offset: [0.0, -0.45],
    scaleOf: 'tree',
    size: 1.0,
    turn: 30,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(0, 2),
    offset: [0.45, 0.35],
    scaleOf: 'tree',
    size: 0.85,
    turn: 30,
  },
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(4, -2),
    offset: [0.3, -0.3],
    scaleOf: 'tree',
    size: 1.1,
    turn: 260,
  },
  // A thicket in the grove that hides whoever stands behind it.
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(1, 2),
    offset: [-0.3, 0.5],
    scaleOf: 'tree',
    size: 1.2,
    turn: 45,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(1, 2),
    offset: [0.08, 0.52],
    scaleOf: 'tree',
    size: 1.15,
    turn: 15,
  },
  // What is left of an older sanctuary.
  {
    assetId: 'architecture-doric-kit',
    node: 'column',
    coordinate: at(-2, 0),
    offset: [-0.42, -0.42],
    scaleOf: 'architecture',
  },
  {
    assetId: 'architecture-doric-kit',
    node: 'column-broken',
    coordinate: at(-2, 0),
    offset: [0.02, -0.42],
    scaleOf: 'architecture',
    turn: 40,
  },
  {
    assetId: 'architecture-doric-kit',
    node: 'column',
    coordinate: at(-2, 0),
    offset: [0.46, -0.42],
    scaleOf: 'architecture',
    size: 0.98,
  },
  {
    assetId: 'architecture-doric-kit',
    node: 'pedestal',
    coordinate: at(-2, 0),
    offset: [-0.42, 0.12],
    scaleOf: 'architecture',
    turn: 12,
  },
];

/** Where the soldier stands, to look at the characters in front of the sky, trees or a building. */
export const STANDINGS = ['road', 'wood', 'behind the temple'] as const;
export type Standing = (typeof STANDINGS)[number];
const SOLDIER_TILES: Readonly<Record<Standing, HexCoordinate>> = {
  road: at(0, 0),
  wood: at(1, 2),
  'behind the temple': at(1, -2),
};

/** `whole board` has no fog. The others walk the road up to a place. */
export const STAGES = ['whole board', 'arrival', 'at the temple', 'at the wood'] as const;
export type Stage = (typeof STAGES)[number];

type Positions = Readonly<Record<MemberId, HexCoordinate>>;
const AT_TEMPLE: Positions = {
  soldier: at(0, 0),
  philosopher: at(0, 1),
  spearman: at(1, 0),
  scholar: at(-2, 2),
};
const POSITIONS: Readonly<Record<Stage, Positions>> = {
  'whole board': AT_TEMPLE,
  'at the temple': AT_TEMPLE,
  arrival: { soldier: at(-3, 2), philosopher: at(-4, 2), spearman: at(-3, 1), scholar: at(-4, 3) },
  'at the wood': {
    soldier: at(2, -1),
    philosopher: at(1, 0),
    spearman: at(2, 0),
    scholar: at(0, 0),
  },
};
const TURNS: Readonly<Record<MemberId, number>> = {
  soldier: 8,
  philosopher: -38,
  spearman: 20,
  scholar: 30,
};

export const MINOTAUR: FigurePlacement = { id: 'minotaur', coordinate: at(3, -2), turn: -42 };

export function partyPlacements(
  stage: Stage,
  standing: Standing,
  party: PartySize,
): readonly FigurePlacement[] {
  const positions = POSITIONS[stage];
  return membersOf(party).map((id) => ({
    id,
    coordinate:
      id === 'soldier' && stage === 'whole board' ? SOLDIER_TILES[standing] : positions[id],
    turn: TURNS[id],
  }));
}

export const BOARD = createHexBoard(
  TILES.map(({ coordinate }) => ({
    coordinate,
    terrainId: isForest(coordinate) ? 'forest' : 'plains',
    elevation: 0,
    traversable: hexKey(coordinate) !== hexKey(TEMPLE_TILE),
    movementCost: isForest(coordinate) ? 2 : 1,
  })),
);

const SIGHT = 2;

/** What a party knows that walked the road up to the soldier. Null without fog. */
export function explorationAt(
  stage: Stage,
  party: readonly FigurePlacement[],
): ExplorationState | null {
  if (stage === 'whole board') return null;
  const front = hexKey(POSITIONS[stage].soldier);
  let exploration = createExploration();
  for (const step of ROAD) {
    exploration = discoverRadius(exploration, BOARD, step, SIGHT);
    if (hexKey(step) === front) break;
  }
  return setVisibleTiles(
    exploration,
    BOARD,
    party.flatMap(({ coordinate }) => hexesInRadius(coordinate, SIGHT)),
  );
}
