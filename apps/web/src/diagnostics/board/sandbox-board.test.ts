import {
  createIrregularFixture,
  currentBoard,
  explorationStatus,
  hexKey,
  knownBoard,
  planMovement,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { executeDiagnosticCommand } from './diagnostic-game.ts';
import { CROSSING } from './fixtures.ts';
import { costsAlong, projectBoard, unreachableTiles } from './sandbox-board.ts';

const { game } = useBoardSandboxStore.getInitialState();
const { session } = game;
const status = (coordinate: HexCoordinate) => explorationStatus(session.exploration, coordinate);

it('knows the cost up to every tile of the path', () => {
  const known = knownBoard(session);
  const plan = planMovement(session, 'character-1', { q: 1, r: -2 });
  if (!plan.found) throw new Error('There is no path');
  const costs = costsAlong(known, plan);
  expect(costs.get(hexKey({ q: 0, r: 0 }))).toBe(0);
  expect(costs.get(hexKey({ q: 1, r: -2 }))).toBe(plan.cost);
  expect(costs.size).toBe(plan.path.length);
});

it('finds known tiles without a way, until the crossing opens', () => {
  const east = hexKey({ q: 2, r: 0 });
  expect(unreachableTiles(session, 'character-1').map(hexKey)).toContain(east);
  const opened = executeDiagnosticCommand(
    game,
    { type: 'debug-change-tile', update: { coordinate: CROSSING, traversable: true } },
    { playerId: 'player-1', expectedRevision: 0 },
  );
  if (!opened.ok) throw new Error(opened.reason);
  expect(unreachableTiles(opened.game.session, 'character-1').map(hexKey)).not.toContain(east);
});

describe('projection', () => {
  const board = currentBoard(session);
  const { exploration } = session;

  it('shows the status of the engine, and nothing about unknown tiles', () => {
    const model = projectBoard({ board, exploration }, false);
    expect(model.tiles).toHaveLength(board.tiles.size);
    for (const tile of model.tiles) {
      const { coordinate } = tile.view;
      expect(tile.status).toBe(status(coordinate));
      if (tile.status === 'unknown') {
        expect(tile.view).toEqual({
          coordinate,
          terrainId: 'unknown',
          elevation: 0,
          traversable: false,
          movementCost: 0,
        });
      } else {
        expect(tile.view).toMatchObject({ ...board.tiles.get(hexKey(coordinate)) });
      }
    }
  });

  it('shows everything in the debug view, in the same extent', () => {
    const whole = projectBoard({ board, exploration }, true);
    expect(whole.tiles.every((tile) => tile.status === 'visible')).toBe(true);
    expect(projectBoard({ board, exploration }, false).bounds).toEqual(whole.bounds);
  });

  it('accepts any board of the engine', () => {
    const irregular = createIrregularFixture();
    expect(projectBoard({ board: irregular, exploration: {} }, true).tiles).toHaveLength(
      irregular.tiles.size,
    );
  });
});
