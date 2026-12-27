import {
  createIrregularFixture,
  createOpenableRouteFixture,
  explorationStatus,
  findPath,
  hexDistance,
  hexKey,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { CROSSING, DEFAULT_FIXTURE } from './fixtures.ts';
import { CHARACTER_IDS } from './party.ts';
import { projectBoard, unreachableTiles } from './sandbox-board.ts';
import {
  changeTile,
  costsAlong,
  createSimulation,
  knownBoard,
  moveCharacter,
  planMovement,
  resetExploration,
  setBudget,
  setSightRadius,
  type Simulation,
} from './simulation.ts';

const ID = 'character-1';
const start = createSimulation(DEFAULT_FIXTURE);
const plan = (simulation: Simulation, destination: HexCoordinate) =>
  planMovement(simulation, knownBoard(simulation), ID, destination);
const move = (simulation: Simulation, destination: HexCoordinate) => {
  const result = moveCharacter(simulation, ID, destination);
  if (!result) throw new Error(`Cannot move to ${hexKey(destination)}`);
  return result.simulation;
};
const status = ({ exploration }: Simulation, coordinate: HexCoordinate) =>
  explorationStatus(exploration, coordinate);

describe('planning', () => {
  it('is the path of game-core on the known board', () => {
    const destination = { q: -1, r: 2 };
    const result = findPath(knownBoard(start), { q: 0, r: 0 }, destination);
    expect(result.found).toBe(true);
    expect(plan(start, destination)).toMatchObject({
      status: 'ready',
      ...(result.found && { path: result.path, cost: result.cost }),
    });
  });

  it('tells apart why a destination is impossible', () => {
    expect(plan(start, { q: 0, r: 0 })).toEqual({ status: 'already-there' });
    expect(plan(start, { q: 99, r: 0 })).toEqual({ status: 'no-tile' });
    expect(plan(start, { q: 0.5, r: 0 })).toEqual({ status: 'no-tile' });
    expect(plan(start, CROSSING)).toEqual({ status: 'unreachable' });
    expect(plan(start, { q: 5, r: 0 })).toEqual({ status: 'unknown-tile' });
    expect(plan(setBudget(start, ID, 1), { q: -1, r: 2 })).toMatchObject({ status: 'over-budget' });
  });

  it('does not use tiles that the party does not know', () => {
    const { board, opening } = createOpenableRouteFixture();
    const at = { q: 0, r: 0 };
    const simulation = createSimulation(
      {
        board,
        start: { 'character-1': at, 'character-2': at, 'character-3': at, 'character-4': at },
      },
      1,
    );
    const [open] = opening;
    if (!open) throw new Error('There is no opening');
    // Far away, it opens unnoticed.
    expect(plan(changeTile(simulation, open), open.coordinate)).toEqual({
      status: 'unknown-tile',
    });
  });

  it('knows the cost up to every tile of the path', () => {
    const known = knownBoard(start);
    const planned = plan(setBudget(start, ID, 0), { q: 1, r: -2 });
    if (!('path' in planned)) throw new Error('There is no path');
    const costs = planned.path.map((coordinate) =>
      costsAlong(known, planned).get(hexKey(coordinate)),
    );
    expect(costs[0]).toBe(0);
    expect(costs.at(-1)).toBe(planned.cost);
    expect(costsAlong(known, planned).size).toBe(planned.path.length);
  });
});

describe('moving', () => {
  it('changes one character, its budget and exploration together', () => {
    const planned = plan(start, { q: -1, r: 2 });
    const moved = move(start, { q: -1, r: 2 });
    if (!('cost' in planned)) throw new Error('There is no path');
    expect(moved.characters[ID]).toMatchObject({
      position: { q: -1, r: 2 },
      budget: 5,
      remaining: 5 - planned.cost,
    });
    for (const id of CHARACTER_IDS.slice(1)) {
      expect(moved.characters[id]).toBe(start.characters[id]);
    }
    expect(start.characters[ID].position).toEqual({ q: 0, r: 0 });
  });

  it('refuses everything that is not ready', () => {
    for (const destination of [{ q: 0, r: 0 }, CROSSING, { q: 5, r: 0 }, { q: 99, r: 0 }]) {
      expect(moveCharacter(start, ID, destination)).toBeNull();
    }
    expect(moveCharacter(setBudget(start, ID, 1), ID, { q: -1, r: 2 })).toBeNull();
  });

  it('allows several characters on one tile', () => {
    const position = start.characters['character-2'].position;
    expect(move(start, position).characters[ID].position).toEqual(position);
  });

  it('rejects budgets that make no sense', () => {
    for (const budget of [-1, 1.5, NaN]) {
      expect(() => setBudget(start, ID, budget)).toThrow(RangeError);
    }
  });
});

describe('changing the board', () => {
  it('opens and closes the way across the river', () => {
    const opened = changeTile(start, { coordinate: CROSSING, traversable: true });
    expect(plan(opened, CROSSING)).toMatchObject({ status: 'ready', cost: 1 });
    expect(unreachableTiles(start, ID).map(hexKey)).toContain(hexKey({ q: 2, r: 0 }));
    expect(unreachableTiles(opened, ID).map(hexKey)).not.toContain(hexKey({ q: 2, r: 0 }));
    const costly = changeTile(opened, { coordinate: CROSSING, movementCost: 4 });
    expect(plan(costly, CROSSING)).toMatchObject({ status: 'ready', cost: 4 });
    const closed = changeTile(costly, { coordinate: CROSSING, traversable: false });
    expect(moveCharacter(closed, ID, CROSSING)).toBeNull();
  });
});

describe('exploration', () => {
  it('begins with what the characters see', () => {
    for (const { coordinate } of start.board.tiles.values()) {
      const isSeen = CHARACTER_IDS.some(
        (id) => hexDistance(start.characters[id].position, coordinate) <= 2,
      );
      expect(status(start, coordinate)).toBe(isSeen ? 'visible' : 'unknown');
    }
  });

  it('reveals on the way, and remembers what is out of sight', () => {
    const near = setSightRadius(start, 0);
    const alone = resetExploration(near);
    expect(Object.keys(alone.exploration)).toHaveLength(4);
    // Without sight nothing but the own tile is known, so there is nowhere to go.
    expect(plan(alone, { q: -1, r: 2 })).toEqual({ status: 'unknown-tile' });

    const moved = move(resetExploration(setSightRadius(start, 1)), { q: 0, r: 1 });
    const further = move(moved, { q: -1, r: 2 });
    expect(status(further, { q: -1, r: 3 })).toBe('visible');
    const before = Object.keys(moved.exploration);
    expect(Object.keys(further.exploration)).toEqual(expect.arrayContaining(before));
    expect(Object.values(further.exploration)).toContain('discovered');
    expect(Object.values(resetExploration(further).exploration)).not.toContain('discovered');
  });

  it('forgets nothing when sight gets shorter', () => {
    const shorter = setSightRadius(start, 0);
    expect(Object.keys(shorter.exploration)).toHaveLength(Object.keys(start.exploration).length);
    expect(status(shorter, { q: 0, r: 0 })).toBe('visible');
    expect(status(shorter, { q: 0, r: 2 })).toBe('discovered');
  });
});

describe('projection', () => {
  it('shows the status of the engine, and nothing about unknown tiles', () => {
    const model = projectBoard(start, false);
    expect(model.tiles).toHaveLength(start.board.tiles.size);
    for (const tile of model.tiles) {
      const { coordinate } = tile.view;
      expect(tile.status).toBe(status(start, coordinate));
      const real = start.board.tiles.get(hexKey(coordinate));
      if (tile.status === 'unknown') {
        expect(tile.view).toEqual({
          coordinate,
          terrainId: 'unknown',
          elevation: 0,
          traversable: false,
          movementCost: 0,
        });
      } else {
        expect(tile.view).toMatchObject({ ...real });
      }
    }
  });

  it('shows everything in the debug view, in the same extent', () => {
    const whole = projectBoard(start, true);
    expect(whole.tiles.every(({ status: each }) => each === 'visible')).toBe(true);
    expect(projectBoard(start, false).bounds).toEqual(whole.bounds);
  });

  it('accepts any board of the engine', () => {
    const board = createIrregularFixture();
    expect(projectBoard({ board, exploration: {} }, true).tiles).toHaveLength(board.tiles.size);
  });
});
