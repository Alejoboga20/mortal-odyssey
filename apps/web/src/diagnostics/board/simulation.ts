import {
  createExploration,
  createHexBoard,
  discoverRadius,
  findPath,
  findReachableTiles,
  hasHexTile,
  hexEquals,
  hexesInRadius,
  hexKey,
  setVisibleTiles,
  toExploredHexBoardView,
  updateHexTiles,
  type ExplorationState,
  type HexBoard,
  type HexCoordinate,
  type HexKey,
  type HexTileUpdate,
  type ReachableTile,
} from '@mortal-odyssey/game-core';

import type { BoardFixture } from './fixtures.ts';
import { CHARACTER_IDS, type CharacterId } from './party.ts';

/*
 * The logical state of the sandbox: plain immutable data and pure functions over game-core. It knows
 * nothing about players, devices or rendering.
 *
 * DIAGNOSTIC RULES, not those of the game: see docs/INTERACTIVE_BOARD_SANDBOX.md#diagnostic-rules.
 */

export const DEFAULT_BUDGET = 5;
export const DEFAULT_SIGHT_RADIUS = 2;

export interface SandboxCharacter {
  readonly id: CharacterId;
  readonly name: string;
  readonly position: HexCoordinate;
  /** What a reset restores. */
  readonly budget: number;
  readonly remaining: number;
}

export interface Simulation {
  readonly board: HexBoard;
  /** One state that the whole party shares. */
  readonly exploration: ExplorationState;
  readonly sightRadius: number;
  /** One entry per identifier, so there are always four. */
  readonly characters: Readonly<Record<CharacterId, SandboxCharacter>>;
}

export type MovementPlan =
  | {
      readonly status: 'ready' | 'over-budget';
      /** As `findPath` returned it, from the character to the destination. */
      readonly path: readonly HexCoordinate[];
      readonly cost: number;
    }
  | { readonly status: 'already-there' | 'unknown-tile' | 'no-tile' | 'unreachable' };

export function createSimulation(
  { board, start }: Pick<BoardFixture, 'board' | 'start'>,
  sightRadius = DEFAULT_SIGHT_RADIUS,
): Simulation {
  const character = (id: CharacterId): SandboxCharacter => ({
    id,
    name: `Character ${CHARACTER_IDS.indexOf(id) + 1}`,
    position: start[id],
    budget: DEFAULT_BUDGET,
    remaining: DEFAULT_BUDGET,
  });
  return resetExploration({
    board,
    exploration: createExploration(),
    sightRadius,
    characters: {
      'character-1': character('character-1'),
      'character-2': character('character-2'),
      'character-3': character('character-3'),
      'character-4': character('character-4'),
    },
  });
}

/**
 * The board as far as the party knows it. Every plan uses it, so that no route or cost gives away
 * what has not been discovered.
 */
export function knownBoard({ board, exploration }: Simulation): HexBoard {
  return createHexBoard(toExploredHexBoardView(board, exploration).tiles);
}

/** @param known From `knownBoard`. */
export function planMovement(
  { board, characters }: Simulation,
  known: HexBoard,
  id: CharacterId,
  destination: HexCoordinate,
): MovementPlan {
  const { position, remaining } = characters[id];
  if (!hasHexTile(board, destination)) return { status: 'no-tile' };
  if (hexEquals(position, destination)) return { status: 'already-there' };
  const result = findPath(known, position, destination);
  if (!result.found) {
    return { status: result.reason === 'unreachable' ? 'unreachable' : 'unknown-tile' };
  }
  const { path, cost } = result;
  return { status: cost <= remaining ? 'ready' : 'over-budget', path, cost };
}

/** The lowest cost to every tile of a path, by `hexKey`. */
export function costsAlong(
  known: HexBoard,
  plan: MovementPlan | null,
): ReadonlyMap<HexKey, number> {
  if (!plan || !('path' in plan)) return new Map();
  const [start] = plan.path;
  const onPath = new Set(plan.path.map(hexKey));
  return costsByKey(
    (start ? findReachableTiles(known, start, plan.cost) : []).filter(({ coordinate }) =>
      onPath.has(hexKey(coordinate)),
    ),
  );
}

export const costsByKey = (tiles: readonly ReachableTile[]): ReadonlyMap<HexKey, number> =>
  new Map(tiles.map(({ coordinate, cost }) => [hexKey(coordinate), cost]));

/**
 * Moves a character along the cheapest known path, pays for it and reveals what is seen on the way,
 * all in one step. Returns null, and changes nothing, unless the plan is `ready`.
 */
export function moveCharacter(
  simulation: Simulation,
  id: CharacterId,
  destination: HexCoordinate,
): { readonly simulation: Simulation; readonly path: readonly HexCoordinate[] } | null {
  const plan = planMovement(simulation, knownBoard(simulation), id, destination);
  if (plan.status !== 'ready') return null;
  const { board, sightRadius } = simulation;
  let { exploration } = simulation;
  for (const step of plan.path) {
    exploration = discoverRadius(exploration, board, step, sightRadius);
  }
  const moved = changeCharacter(simulation, id, {
    position: destination,
    remaining: simulation.characters[id].remaining - plan.cost,
  });
  return { simulation: look({ ...moved, exploration }), path: plan.path };
}

/** Gives a character a new budget, all of it unspent. */
export function setBudget(simulation: Simulation, id: CharacterId, budget: number): Simulation {
  if (!Number.isSafeInteger(budget) || budget < 0) {
    throw new RangeError(`Invalid budget ${String(budget)}: expected a non-negative integer`);
  }
  return changeCharacter(simulation, id, { budget, remaining: budget });
}

/** Changes the logical board. Whatever is calculated from it follows. */
export function changeTile(simulation: Simulation, update: HexTileUpdate): Simulation {
  return { ...simulation, board: updateHexTiles(simulation.board, [update]) };
}

/** A smaller radius forgets nothing: what is out of sight stays discovered. */
export function setSightRadius(simulation: Simulation, sightRadius: number): Simulation {
  return look({ ...simulation, sightRadius });
}

/** Forgets everything except what the characters see from where they are. */
export function resetExploration(simulation: Simulation): Simulation {
  return look({ ...simulation, exploration: createExploration() });
}

/** What any character sees is visible to all. */
function look(simulation: Simulation): Simulation {
  const { board, exploration, sightRadius, characters } = simulation;
  const seen = CHARACTER_IDS.flatMap((id) => hexesInRadius(characters[id].position, sightRadius));
  return { ...simulation, exploration: setVisibleTiles(exploration, board, seen) };
}

function changeCharacter(
  simulation: Simulation,
  id: CharacterId,
  changes: Partial<Omit<SandboxCharacter, 'id'>>,
): Simulation {
  const { characters } = simulation;
  return {
    ...simulation,
    characters: { ...characters, [id]: { ...characters[id], ...changes } },
  };
}
