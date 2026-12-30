import { createHexBoard, hexesInRadius, hexKey } from '@mortal-odyssey/game-core';

import type { PartySize } from './figures.ts';
import { membersOf } from './figures.ts';
import { at, openTile, type FigurePlacement, type PropPlacement } from './placement.ts';

/*
 * The combat-scale scene of GR-09: the court of a ruined sanctuary. The same miniatures as on the map, between
 * columns and trees at their proportions. A picture without a fight: no turns, damage or targets.
 */

const RADIUS = 3;
const KIT = 'architecture-doric-kit';

export const PROPS: readonly PropPlacement[] = [
  // The remains of a colonnade close the court in the north. Two columns to a tile, as they once stood.
  {
    assetId: KIT,
    node: 'column',
    coordinate: at(0, -3),
    offset: [-0.4, 0],
    scaleOf: 'architecture',
    turn: 0,
  },
  {
    assetId: KIT,
    node: 'column',
    coordinate: at(0, -3),
    offset: [0.47, 0],
    scaleOf: 'architecture',
    turn: 0,
  },
  {
    assetId: KIT,
    node: 'column',
    coordinate: at(1, -3),
    offset: [-0.4, 0],
    scaleOf: 'architecture',
    turn: 90,
  },
  {
    assetId: KIT,
    node: 'column-broken',
    coordinate: at(1, -3),
    offset: [0.47, 0],
    scaleOf: 'architecture',
    turn: 25,
  },
  {
    assetId: KIT,
    node: 'column-broken',
    coordinate: at(2, -3),
    offset: [-0.4, 0],
    scaleOf: 'architecture',
    turn: 70,
  },
  {
    assetId: KIT,
    node: 'column',
    coordinate: at(2, -3),
    offset: [0.47, 0],
    scaleOf: 'architecture',
    turn: 0,
  },
  // A wall and an altar with offerings.
  {
    assetId: KIT,
    node: 'wall-section',
    coordinate: at(-2, -1),
    offset: [0, 0],
    scaleOf: 'architecture',
    turn: 18,
  },
  {
    assetId: KIT,
    node: 'stairs',
    coordinate: at(2, -2),
    offset: [0.1, -0.1],
    scaleOf: 'architecture',
    turn: -28,
  },
  {
    assetId: KIT,
    node: 'pedestal',
    coordinate: at(3, -2),
    offset: [-0.1, 0.1],
    scaleOf: 'architecture',
    turn: -28,
  },
  {
    assetId: KIT,
    node: 'column-broken',
    coordinate: at(-2, 2),
    offset: [0, 0],
    scaleOf: 'architecture',
    turn: 200,
  },
  {
    assetId: KIT,
    node: 'pedestal',
    coordinate: at(1, 2),
    offset: [0.3, 0.2],
    scaleOf: 'architecture',
    turn: 20,
  },
  { assetId: 'item-amphora', coordinate: at(3, -2), offset: [0.42, 0.4], scaleOf: 'prop' },
  {
    assetId: 'item-amphora',
    coordinate: at(3, -2),
    offset: [0.1, 0.62],
    scaleOf: 'prop',
    size: 0.8,
    turn: 50,
  },
  {
    assetId: 'item-amphora',
    coordinate: at(-2, 2),
    offset: [0.55, 0.1],
    scaleOf: 'prop',
    turn: 100,
  },
  // Trees at the size that they have next to a person.
  { assetId: 'prop-olive-tree-001', coordinate: at(-3, 1), scaleOf: 'tree' },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(3, -3),
    offset: [0.1, -0.2],
    scaleOf: 'tree',
    size: 0.8,
  },
  {
    assetId: 'prop-cypress-tree-001',
    coordinate: at(-1, -2),
    offset: [-0.2, -0.2],
    scaleOf: 'tree',
    size: 0.72,
    turn: 70,
  },
  {
    assetId: 'prop-olive-tree-001',
    coordinate: at(2, 1),
    offset: [0.2, 0.1],
    scaleOf: 'tree',
    size: 0.85,
    turn: 150,
  },
];
const blocked = new Set(PROPS.map(({ coordinate }) => hexKey(coordinate)));

export const TILES = hexesInRadius(at(0, 0), RADIUS).map((coordinate) =>
  openTile(coordinate, false),
);

export const BOARD = createHexBoard(
  TILES.map(({ coordinate }) => ({
    coordinate,
    terrainId: 'plains',
    elevation: 0,
    traversable: !blocked.has(hexKey(coordinate)),
    movementCost: 1,
  })),
);

export const MINOTAUR: FigurePlacement = { id: 'minotaur', coordinate: at(1, 0), turn: -62 };

const MEMBERS: Readonly<Record<string, Omit<FigurePlacement, 'id'>>> = {
  soldier: { coordinate: at(0, 0), turn: 72 },
  philosopher: { coordinate: at(-1, 0), turn: 62 },
  spearman: { coordinate: at(1, -1), turn: 20 },
  scholar: { coordinate: at(-1, 1), turn: 78 },
};

export const partyPlacements = (party: PartySize): readonly FigurePlacement[] =>
  membersOf(party).map((id) => ({ id, coordinate: at(0, 0), turn: 0, ...MEMBERS[id] }));
