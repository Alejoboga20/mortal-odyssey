import { createHexBoard, type ExplorationState } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { createExploredBoardModel } from './explored-board.ts';

const boardWith = (secret: { terrainId: string; elevation: number; movementCost: number }) =>
  createHexBoard([
    {
      coordinate: { q: 0, r: 0 },
      terrainId: 'plains',
      elevation: 0,
      traversable: true,
      movementCost: 1,
    },
    {
      coordinate: { q: 1, r: 0 },
      terrainId: 'forest',
      elevation: 1,
      traversable: true,
      movementCost: 2,
    },
    { coordinate: { q: 2, r: 0 }, traversable: false, ...secret },
  ]);
const exploration: ExplorationState = { '0,0': 'visible', '1,0': 'discovered' };

it('passes on what is known, with its status', () => {
  const model = createExploredBoardModel(
    boardWith({ terrainId: 'forest', elevation: 0, movementCost: 1 }),
    exploration,
  );
  expect(model.tiles.map(({ status }) => status)).toEqual(['visible', 'discovered', 'unknown']);
  expect(model.tiles[1]?.view).toMatchObject({ terrainId: 'forest', elevation: 1 });
});

it('is the same whatever an unknown tile hides', () => {
  const tilesWith = (secret: Parameters<typeof boardWith>[0]) =>
    createExploredBoardModel(boardWith(secret), exploration).tiles;
  expect(tilesWith({ terrainId: 'ruins', elevation: 3, movementCost: 9 })).toEqual(
    tilesWith({ terrainId: 'plains', elevation: 0, movementCost: 1 }),
  );
});
