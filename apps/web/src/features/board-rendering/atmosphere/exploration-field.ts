import { hexKey, hexToWorld, worldToHex, type ExplorationStatus } from '@mortal-odyssey/game-core';

import type { BoardModel } from '../adapters/board-model.ts';
import {
  blurGround,
  groundAreaOf,
  rasterizeGround,
  type GroundArea,
  type GroundMapSize,
} from './ground-map.ts';

/** Texels per tile radius. Enough for a soft edge, and small enough to update while it changes. */
const DETAIL = 8;
/** Around the outermost tile centres, so that fog can roll over the edge of the board. */
const MARGIN = 2;
/** How far fog reaches beyond the outline of the board, from the middle of an unknown tile. */
const OVERHANG = 1.12;
/** How fast changes appear, per second. */
const RESPONSIVENESS = 4;
/** Below what one step of an 8-bit texture can show. */
const SETTLED = 1 / 512;

/** The ground that the exploration of a board covers. Also the extent of the clouds over it. */
export const explorationAreaOf = ({ bounds, layout }: BoardModel): GroundArea =>
  groundAreaOf(bounds, MARGIN * layout.tileRadius);

/**
 * The exploration of a board as a soft picture of the ground, for shaders. Red is how unknown a place is,
 * green how much it is only remembered.
 *
 * It is made from the statuses in a board model and nothing else. It cannot give away a hidden tile,
 * because it does not know what is there.
 */
export class ExplorationField {
  readonly area: GroundArea;
  readonly size: GroundMapSize;
  /** RGBA, 8 bits each, row by row from the north-west. */
  readonly pixels: Uint8Array;
  #current: Channels | null = null;
  #target: Channels;

  constructor(model: BoardModel) {
    const { tileRadius } = model.layout;
    this.area = explorationAreaOf(model);
    const texelsPerUnit = DETAIL / tileRadius;
    this.size = {
      columns: Math.ceil(this.area.width * texelsPerUnit),
      rows: Math.ceil(this.area.depth * texelsPerUnit),
    };
    this.pixels = new Uint8Array(this.size.columns * this.size.rows * 4);
    this.#target = this.#measure(model);
    this.advance(0);
  }

  /** The same board, explored differently. The picture follows gradually. */
  show(model: BoardModel): void {
    this.#target = this.#measure(model);
  }

  /** Continues the transition. Returns whether `pixels` changed. The first picture appears at once. */
  advance(seconds: number): boolean {
    const target = this.#target;
    const current = this.#current;
    if (current === target) return false;
    const remaining = Math.exp(-RESPONSIVENESS * seconds);
    let farthest = 0;
    const next = current && {
      unknown: mix(current.unknown, target.unknown),
      remembered: mix(current.remembered, target.remembered),
    };
    this.#current = next && farthest > SETTLED ? next : target;
    this.#paint(this.#current);
    return true;

    function mix(from: Float32Array, to: Float32Array) {
      return from.map((value, index) => {
        const goal = to[index] ?? 0;
        const rest = (value - goal) * remaining;
        farthest = Math.max(farthest, Math.abs(rest));
        return goal + rest;
      });
    }
  }

  #paint({ unknown, remembered }: Channels): void {
    for (const [index, value] of unknown.entries()) {
      this.pixels[index * 4] = Math.round(value * 255);
      this.pixels[index * 4 + 1] = Math.round((remembered[index] ?? 0) * 255);
    }
  }

  #measure(model: BoardModel): Channels {
    const share = (status: ExplorationStatus) =>
      blurGround(
        rasterizeGround(this.area, this.size, (x, z) => (statusAt(model, x, z) === status ? 1 : 0)),
        this.size,
        2,
      );
    return { unknown: share('unknown'), remembered: share('discovered') };
  }
}

interface Channels {
  readonly unknown: Float32Array;
  readonly remembered: Float32Array;
}

/** Off the board, places close to a tile share its status. Null is open space. */
function statusAt(model: BoardModel, x: number, z: number): ExplorationStatus | null {
  const { tileRadius } = model.layout;
  const here = worldToHex({ x, z }, tileRadius);
  const tile = model.tilesByKey.get(hexKey(here));
  if (tile) return tile.status;
  let closest: ExplorationStatus | null = null;
  let shortest = OVERHANG * tileRadius;
  for (const { view, status } of model.tiles) {
    const centre = hexToWorld(view.coordinate, tileRadius);
    const distance = Math.hypot(centre.x - x, centre.z - z);
    if (distance < shortest) [closest, shortest] = [status, distance];
  }
  return closest;
}
