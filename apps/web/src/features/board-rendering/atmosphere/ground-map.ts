/*
 * Small pictures of the ground, seen from above: one value per texel for a place in the world. They tell
 * shaders what tile they are on, with soft transitions. Plain numbers, without Three.js.
 */
import type { BoardBounds } from '../adapters/board-model.ts';

/** The part of the ground that a map covers, in world units. */
export interface GroundArea {
  readonly minX: number;
  readonly minZ: number;
  readonly width: number;
  readonly depth: number;
}

export interface GroundMapSize {
  readonly columns: number;
  readonly rows: number;
}

/** The outermost tile centres, plus a margin that must exceed a tile. */
export function groundAreaOf(bounds: BoardBounds, margin: number): GroundArea {
  return {
    minX: bounds.minX - margin,
    minZ: bounds.minZ - margin,
    width: bounds.maxX - bounds.minX + 2 * margin,
    depth: bounds.maxZ - bounds.minZ + 2 * margin,
  };
}

/** Asks for the value in the middle of every texel, row by row from the north-west. */
export function rasterizeGround(
  area: GroundArea,
  { columns, rows }: GroundMapSize,
  valueAt: (x: number, z: number) => number,
): Float32Array {
  const values = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row += 1) {
    const z = area.minZ + ((row + 0.5) / rows) * area.depth;
    for (let column = 0; column < columns; column += 1) {
      const x = area.minX + ((column + 0.5) / columns) * area.width;
      values[row * columns + column] = valueAt(x, z);
    }
  }
  return values;
}

/** Averages over a square of `2 * radius + 1` texels. Repeating it approaches a Gaussian blur. */
export function blurGround(
  values: Float32Array,
  { columns, rows }: GroundMapSize,
  radius: number,
  passes = 2,
): Float32Array {
  let current = values;
  for (let pass = 0; pass < passes; pass += 1) {
    current = blurLines(current, columns, rows, 1, columns, radius);
    current = blurLines(current, rows, columns, columns, 1, radius);
  }
  return current;
}

/** One direction. Beyond the edge, the outermost value continues. */
function blurLines(
  values: Float32Array,
  length: number,
  lines: number,
  step: number,
  lineStep: number,
  radius: number,
): Float32Array {
  const result = new Float32Array(values.length);
  for (let line = 0; line < lines; line += 1) {
    const start = line * lineStep;
    for (let index = 0; index < length; index += 1) {
      let sum = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        const at = Math.min(length - 1, Math.max(0, index + offset));
        sum += values[start + at * step] ?? 0;
      }
      result[start + index * step] = sum / (2 * radius + 1);
    }
  }
  return result;
}
