import {
  createHexBoard,
  discoverRadius,
  discoverTiles,
  explorationStatus,
  findPath,
  getHexTile,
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
} from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import {
  isSameCause,
  type Cause,
  type ChangeTraversalRequest,
  type TraversalChange,
} from '../integration/index.js';
import { remainingRounds, startDuration, type WorldClock } from '../turns/index.js';
import { ofCharacter, payForAction, refuse, runSteps, succeed } from './transitions.js';
import type {
  CharacterAction,
  GameSession,
  SessionRules,
  SessionSuccess,
  SessionTransition,
} from './types.js';

export type MovementPlan =
  | {
      readonly found: true;
      /** From the character to the destination, both included. */
      readonly path: readonly HexCoordinate[];
      readonly cost: number;
    }
  | {
      readonly found: false;
      readonly reason:
        'already-there' | 'tile-not-on-board' | 'tile-not-discovered' | 'no-known-way';
    };

/** The world clock also exists while exploration is on hold. */
export const worldClock = ({ turns }: GameSession): WorldClock =>
  turns.context === 'exploration' ? turns.clock : turns.exploration.clock;

/**
 * The board with the traversal changes that apply now. Their order does not matter: a tile can be
 * entered if it or a change says so and nothing blocks it, and costs add up.
 */
export function currentBoard(session: GameSession): HexBoard {
  const { board } = session;
  const clock = worldClock(session);
  const updates = new Map<HexKey, { isOpen: boolean; isBlocked: boolean; cost: number }>();
  for (const { coordinates, effect, duration } of session.traversalChanges) {
    if (duration && remainingRounds(duration, clock) === 0) continue;
    for (const coordinate of coordinates) {
      const key = hexKey(coordinate);
      const update = updates.get(key) ?? { isOpen: false, isBlocked: false, cost: 0 };
      if (effect.kind === 'open') update.isOpen = true;
      else if (effect.kind === 'block') update.isBlocked = true;
      else update.cost += effect.amount;
      updates.set(key, update);
    }
  }
  if (updates.size === 0) return board;
  return updateHexTiles(
    board,
    [...updates].flatMap(([key, { isOpen, isBlocked, cost }]): HexTileUpdate[] => {
      const tile = board.tiles.get(key);
      if (!tile) return [];
      return [
        {
          coordinate: tile.coordinate,
          traversable: (tile.traversable || isOpen) && !isBlocked,
          movementCost: Math.max(0, tile.movementCost + cost),
        },
      ];
    }),
  );
}

/** What the party knows of it. Plans use this, so that no route gives away undiscovered tiles. */
export const knownBoard = (session: GameSession): HexBoard =>
  createHexBoard(toExploredHexBoardView(currentBoard(session), session.exploration).tiles);

/**
 * The cheapest known way, whatever it costs. A preview: moving calculates it again.
 *
 * @param known To plan several times without building it again.
 */
export function planMovement(
  session: GameSession,
  characterId: CharacterId,
  destination: HexCoordinate,
  known: HexBoard = knownBoard(session),
): MovementPlan {
  const position = ofCharacter(session.positions, characterId);
  if (!hasHexTile(session.board, destination)) return { found: false, reason: 'tile-not-on-board' };
  if (hexEquals(position, destination)) return { found: false, reason: 'already-there' };
  if (!hasHexTile(known, destination)) return { found: false, reason: 'tile-not-discovered' };
  const route = findPath(known, position, destination);
  return route.found ? route : { found: false, reason: 'no-known-way' };
}

/** Internal. Pays for the way, changes the position and lifts the fog along it, or does nothing. */
export function moveCharacter(
  session: GameSession,
  action: CharacterAction,
  destination: HexCoordinate,
  rules: SessionRules,
): SessionTransition {
  const { characterId } = action;
  return runSteps(
    session,
    // Whose turn it is comes before anything about the destination.
    (current) => payForAction(current, action),
    (current) => {
      const plan = planMovement(current, characterId, destination);
      if (!plan.found) return refuse(plan.reason);
      const { path, cost } = plan;
      return runSteps(
        current,
        (unpaid) => payForAction(unpaid, { ...action, cost: { movement: cost } }),
        (paid) => {
          const to = path.at(-1) ?? destination;
          const positions = { ...paid.positions, [characterId]: to };
          return succeed({ ...paid, positions }, [
            { type: 'character-moved', characterId, path, cost },
          ]);
        },
        (moved) => {
          let { exploration } = moved;
          for (const step of path) {
            exploration = discoverRadius(exploration, moved.board, step, rules.sightRadius);
          }
          return explored(moved, updateVisibility({ ...moved, exploration }, rules));
        },
      );
    },
  );
}

/** Makes exactly what the characters see from where they are visible. Forgets nothing. */
export function updateVisibility(session: GameSession, { sightRadius }: SessionRules): GameSession {
  const seen = Object.values(session.positions).flatMap((position) =>
    hexesInRadius(position, sightRadius),
  );
  return {
    ...session,
    exploration: setVisibleTiles(session.exploration, session.board, seen),
  };
}

/** Lets the party know tiles without being there. They are discovered, not visible. */
export const revealTiles = (
  session: GameSession,
  coordinates: readonly HexCoordinate[],
): SessionSuccess =>
  explored(session, {
    ...session,
    exploration: discoverTiles(session.exploration, session.board, coordinates),
  });

/**
 * Opens, blocks or changes the cost of tiles, for some rounds or until it is ended by its cause.
 *
 * @throws RangeError when the identifier is in use, or a tile does not exist.
 */
export function changeTraversal(
  session: GameSession,
  { changeId, cause, coordinates, effect, rounds }: Omit<ChangeTraversalRequest, 'type'>,
): SessionSuccess {
  const change: TraversalChange = {
    changeId,
    cause,
    coordinates,
    effect,
    duration: rounds === null ? null : startDuration(worldClock(session), rounds),
  };
  const traversalChanges = [...session.traversalChanges, change];
  checkTraversalChanges(session.board, traversalChanges);
  return succeed({ ...session, traversalChanges }, [{ type: 'traversal-changed', change }]);
}

/** Ends every change with this cause. Does nothing when there is none. */
export const endTraversalChanges = (session: GameSession, cause: Cause): SessionSuccess =>
  dropTraversalChanges(session, (change) => isSameCause(change.cause, cause));

/** Internal. Changes that are over already have no effect. This forgets them. */
export const dropExpiredTraversalChanges = (session: GameSession): SessionSuccess =>
  dropTraversalChanges(
    session,
    ({ duration }) => duration !== null && remainingRounds(duration, worldClock(session)) === 0,
  );

/** Internal. @throws RangeError */
export function checkTraversalChanges(board: HexBoard, changes: readonly TraversalChange[]): void {
  const seen = new Set<string>();
  for (const { changeId, coordinates } of changes) {
    if (seen.has(changeId)) throw new RangeError(`Duplicate traversal change "${changeId}"`);
    seen.add(changeId);
    for (const coordinate of coordinates) {
      if (!getHexTile(board, coordinate)) {
        throw new RangeError(`Traversal change "${changeId}" has no tile at ${hexKey(coordinate)}`);
      }
    }
  }
}

function dropTraversalChanges(
  session: GameSession,
  isOver: (change: TraversalChange) => boolean,
): SessionSuccess {
  const ended = session.traversalChanges.filter(isOver);
  if (ended.length === 0) return succeed(session);
  return succeed(
    {
      ...session,
      traversalChanges: session.traversalChanges.filter((change) => !ended.includes(change)),
    },
    ended.map((change) => ({ type: 'traversal-change-ended', change })),
  );
}

/** Reports what `after` knows and `before` did not. */
function explored(before: GameSession, after: GameSession): SessionSuccess {
  const coordinates = newlyKnown(before.exploration, after);
  return succeed(after, coordinates.length > 0 ? [{ type: 'tiles-discovered', coordinates }] : []);
}

const newlyKnown = (before: ExplorationState, { board, exploration }: GameSession) =>
  Array.from(board.tiles.values(), ({ coordinate }) => coordinate).filter(
    (coordinate) =>
      explorationStatus(before, coordinate) === 'unknown' &&
      explorationStatus(exploration, coordinate) !== 'unknown',
  );
