import {
  HEX_DIRECTIONS,
  hexKey,
  subtractHexes,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';

import type { ContextScale } from '../../features/board-rendering/context-scale.ts';
import type { FigureId } from './figures.ts';

/*
 * How the two scenes describe what they show. Everything is written down, nothing is random, and nothing
 * draws from the random numbers of the game.
 */

export interface TilePlacement {
  readonly coordinate: HexCoordinate;
  readonly assetId: string;
  /** Sixths of a full turn, counter-clockwise seen from above. */
  readonly turns: number;
  /** Without plants and stones, for calm places and against repetition. */
  readonly isBare?: boolean;
}

export interface PropPlacement {
  readonly assetId: string;
  /** Only this node of the model, brought to the origin. */
  readonly node?: string;
  readonly coordinate: HexCoordinate;
  /** From the middle of the tile, in units of its radius. */
  readonly offset?: readonly [x: number, z: number];
  /** Degrees, counter-clockwise seen from above. */
  readonly turn?: number;
  readonly scaleOf: keyof ContextScale;
  /** Cosmetic difference between equal models. */
  readonly size?: number;
}

export interface FigurePlacement {
  readonly id: FigureId;
  readonly coordinate: HexCoordinate;
  /** Degrees, counter-clockwise seen from above. At 0 a figure looks to the south. */
  readonly turn: number;
}

export const at = (q: number, r: number): HexCoordinate => ({ q, r });
export const mod = (value: number, divisor: number) => ((value % divisor) + divisor) % divisor;

/** Edges that a path crosses, before turning the tile. As `parameters.path` in the registry. */
export const TILE_PATHS: Readonly<Record<string, readonly number[]>> = {
  'terrain-plains-001': [0, 3],
  'terrain-plains-002': [],
  'terrain-plains-003': [0, 2],
  'terrain-plains-004': [],
  'terrain-forest-001': [0, 3],
  'terrain-forest-002': [],
  'terrain-forest-003': [0, 2],
  'terrain-forest-004': [],
};

const edgeTowards = (from: HexCoordinate, to: HexCoordinate): number => {
  const step = hexKey(subtractHexes(to, from));
  return HEX_DIRECTIONS.findIndex((direction) => hexKey(direction) === step);
};

/**
 * Tiles for a road through these coordinates, each a neighbour of the one before. The first and the last one
 * lie at the edge of the board or lead on to `before` and `after`.
 *
 * @throws RangeError where the road turns sharper than the approved tiles can.
 */
export function layRoad(
  before: HexCoordinate,
  road: readonly HexCoordinate[],
  after: HexCoordinate,
  isForest: (coordinate: HexCoordinate) => boolean,
): readonly TilePlacement[] {
  const whole = [before, ...road, after];
  return road.map((coordinate, index) => {
    const enters = edgeTowards(coordinate, whole[index] ?? coordinate);
    const leaves = edgeTowards(coordinate, whole[index + 2] ?? coordinate);
    const kind = isForest(coordinate) ? 'forest' : 'plains';
    const bend = mod(leaves - enters, 6);
    if (enters < 0 || leaves < 0 || bend < 2 || bend > 4) {
      throw new RangeError(`No tile continues the road at ${hexKey(coordinate)}`);
    }
    if (bend === 3) {
      // Every second one the other way round, so that equal tiles do not follow each other.
      return { coordinate, assetId: `terrain-${kind}-001`, turns: mod(enters + index * 3, 6) };
    }
    return { coordinate, assetId: `terrain-${kind}-003`, turns: bend === 2 ? enters : leaves };
  });
}

/** Tiles without a road: a fixed mixture of both variants and all turns. */
export function openTile(coordinate: HexCoordinate, isForest: boolean): TilePlacement {
  const { q, r } = coordinate;
  const kind = isForest ? 'forest' : 'plains';
  return {
    coordinate,
    assetId: `terrain-${kind}-00${mod(q + r * 2, 3) === 0 ? 2 : 4}`,
    turns: mod(q * 2 + r * 3 + (isForest ? mod(q * r, 3) : 0), 6),
    isBare: !isForest && mod(q * 3 + r * 5, 7) < 3,
  };
}
