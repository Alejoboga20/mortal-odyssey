import { getHexTile, neighborTiles, type HexBoard, type HexTile } from './board.js';
import {
  compareHexes,
  hexDistance,
  hexKey,
  type HexCoordinate,
  type HexKey,
} from './coordinates.js';
import { PriorityQueue } from './priority-queue.js';

/** A move between two adjacent tiles. */
export interface TraversalStep {
  readonly from: HexTile;
  readonly to: HexTile;
}

/**
 * Decides whether a step is possible and what it costs: a finite number that is not negative, or
 * null when the step is blocked.
 *
 * It replaces `defaultTraversalPolicy` completely, so it can also allow what a tile forbids. Call the
 * default from it to keep the values of the tiles. Rules that depend on who moves belong in a closure.
 * It must return the same result for the same step during a search.
 */
export type TraversalPolicy = (step: TraversalStep) => number | null;

export interface TraversalOptions {
  readonly policy?: TraversalPolicy | undefined;
}

export interface PathOptions extends TraversalOptions {
  /**
   * A promise that no step allowed by `policy` costs less than this, which lets `findPath` use A*.
   * Without it, a search with a policy uses Dijkstra's algorithm: same cost, more tiles visited.
   */
  readonly minimumStepCost?: number | undefined;
}

export type PathResult =
  | {
      readonly found: true;
      /** From the start to the target, both included. */
      readonly path: readonly HexCoordinate[];
      /** Sum of the steps. The starting tile costs nothing. */
      readonly cost: number;
    }
  | {
      readonly found: false;
      readonly reason: 'start-not-on-board' | 'target-not-on-board' | 'unreachable';
    };

export interface ReachableTile {
  readonly coordinate: HexCoordinate;
  /** The lowest cost to get here from the start. */
  readonly cost: number;
  /** The tile before this one on a cheapest path, or null for the start. */
  readonly previous: HexCoordinate | null;
}

/** Enters tiles marked as traversable, at their movement cost. */
export const defaultTraversalPolicy: TraversalPolicy = ({ to }) =>
  to.traversable ? to.movementCost : null;

/**
 * A cheapest path between two tiles. Whether the starting tile can be entered is irrelevant.
 * The same arguments always give the same path, also when several cost the same.
 *
 * @throws RangeError when the policy returns an invalid cost or breaks `minimumStepCost`.
 */
export function findPath(
  board: HexBoard,
  start: HexCoordinate,
  target: HexCoordinate,
  options: PathOptions = {},
): PathResult {
  const startTile = getHexTile(board, start);
  if (!startTile) return { found: false, reason: 'start-not-on-board' };
  const targetTile = getHexTile(board, target);
  if (!targetTile) return { found: false, reason: 'target-not-on-board' };

  const { policy, minimumStepCost = policy ? 0 : board.minimumMovementCost } = options;
  assertCost('minimumStepCost', minimumStepCost);

  const visits = search(board, startTile, {
    policy: policy ?? defaultTraversalPolicy,
    budget: Infinity,
    minimumStepCost,
    target: targetTile,
  });
  const end = visits.get(hexKey(target));
  if (!end) return { found: false, reason: 'unreachable' };

  const path: HexCoordinate[] = [];
  for (let visit: Visit | null = end; visit; visit = visit.previous) {
    path.push(visit.tile.coordinate);
  }
  return { found: true, path: path.reverse(), cost: end.cost };
}

/**
 * Every tile whose cheapest path costs `budget` or less, including the start, ordered by cost and
 * then canonically. Empty when the start is not on the board.
 *
 * @param budget Not negative. `Infinity` gives everything connected to the start.
 * @throws RangeError when the budget is invalid or the policy returns an invalid cost.
 */
export function findReachableTiles(
  board: HexBoard,
  start: HexCoordinate,
  budget: number,
  options: TraversalOptions = {},
): ReachableTile[] {
  if (Number.isNaN(budget) || budget < 0) {
    throw new RangeError(
      `Invalid budget ${String(budget)}: expected a number that is not negative`,
    );
  }
  const startTile = getHexTile(board, start);
  if (!startTile) return [];

  const visits = search(board, startTile, {
    policy: options.policy ?? defaultTraversalPolicy,
    budget,
    minimumStepCost: 0,
  });
  return Array.from(visits.values(), ({ tile, cost, previous }) => ({
    coordinate: tile.coordinate,
    cost,
    previous: previous?.tile.coordinate ?? null,
  })).sort((a, b) => a.cost - b.cost || compareHexes(a.coordinate, b.coordinate));
}

/**
 * The path to one of the tiles returned by `findReachableTiles`, from the start to the target, both
 * included. Undefined when the target is not among them.
 */
export function pathToReachableTile(
  reachable: readonly ReachableTile[],
  target: HexCoordinate,
): HexCoordinate[] | undefined {
  const byKey = new Map(reachable.map((tile) => [hexKey(tile.coordinate), tile]));
  let current = byKey.get(hexKey(target));
  if (!current) return undefined;

  const path = [current.coordinate];
  while (current?.previous) {
    path.push(current.previous);
    current = byKey.get(hexKey(current.previous));
  }
  return path.reverse();
}

interface Visit {
  readonly tile: HexTile;
  readonly cost: number;
  readonly previous: Visit | null;
}

interface QueuedVisit {
  readonly visit: Visit;
  /** Cost so far plus the estimate for the rest. */
  readonly estimate: number;
  /** Decides ties. Neighbours are visited in a fixed order, so it is deterministic. */
  readonly sequence: number;
}

interface SearchOptions {
  readonly policy: TraversalPolicy;
  readonly budget: number;
  readonly minimumStepCost: number;
  readonly target?: HexTile;
}

/**
 * A* towards `target`, or Dijkstra's algorithm when there is no target or `minimumStepCost` is 0.
 * The estimate is the geometric distance times the cheapest step, so it never exceeds the real cost.
 */
function search(board: HexBoard, start: HexTile, options: SearchOptions): Map<HexKey, Visit> {
  const { policy, budget, minimumStepCost, target } = options;
  const best = new Map<HexKey, Visit>();
  // On equal estimates the tile with the higher cost so far is closer to the target.
  const queue = new PriorityQueue<QueuedVisit>((a, b) => {
    if (a.estimate !== b.estimate) return a.estimate < b.estimate;
    if (target && a.visit.cost !== b.visit.cost) return a.visit.cost > b.visit.cost;
    return a.sequence < b.sequence;
  });
  let sequence = 0;
  const enqueue = (visit: Visit) => {
    best.set(hexKey(visit.tile.coordinate), visit);
    const remaining = target ? hexDistance(visit.tile.coordinate, target.coordinate) : 0;
    queue.push({ visit, estimate: visit.cost + remaining * minimumStepCost, sequence });
    sequence += 1;
  };

  enqueue({ tile: start, cost: 0, previous: null });
  for (let next = queue.pop(); next; next = queue.pop()) {
    const { visit } = next;
    // A cheaper way to this tile was found after it was queued.
    if (best.get(hexKey(visit.tile.coordinate)) !== visit) continue;
    if (visit.tile === target) break;

    for (const tile of neighborTiles(board, visit.tile.coordinate)) {
      const stepCost = policy({ from: visit.tile, to: tile });
      if (stepCost === null) continue;
      assertCost('step cost', stepCost);
      if (stepCost < minimumStepCost) {
        throw new RangeError(
          `Step cost ${String(stepCost)} is lower than minimumStepCost ${String(minimumStepCost)}`,
        );
      }
      const cost = visit.cost + stepCost;
      const known = best.get(hexKey(tile.coordinate));
      if (cost <= budget && (!known || cost < known.cost)) {
        enqueue({ tile, cost, previous: visit });
      }
    }
  }
  return best;
}

function assertCost(name: string, cost: number): void {
  if (!Number.isFinite(cost) || cost < 0) {
    throw new RangeError(
      `Invalid ${name} ${String(cost)}: expected a finite number that is not negative`,
    );
  }
}
