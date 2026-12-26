/*
 * Hexagon coordinates and the geometry that needs no board.
 * Conventions: pointy-top hexagons; `q` grows to the east and `r` to the south-east.
 * See docs/HEX_BOARD_ENGINE.md.
 */

/** Axial coordinate. The canonical form, and the only one that is serialized. */
export interface HexCoordinate {
  readonly q: number;
  readonly r: number;
}

/** Cube coordinate, where x + y + z = 0. */
export interface CubeCoordinate {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Stable text identifier of a coordinate: `"q,r"`, for example `"3,-1"`. */
export type HexKey = string;

/** Index into `HEX_DIRECTIONS`. */
export type HexDirection = 0 | 1 | 2 | 3 | 4 | 5;

/** Counter-clockwise seen from above, starting at the east. The opposite of `d` is `(d + 3) % 6`. */
export const HEX_DIRECTIONS = [
  { q: 1, r: 0 }, // 0: east
  { q: 1, r: -1 }, // 1: north-east
  { q: 0, r: -1 }, // 2: north-west
  { q: -1, r: 0 }, // 3: west
  { q: -1, r: 1 }, // 4: south-west
  { q: 0, r: 1 }, // 5: south-east
] as const satisfies readonly HexCoordinate[];

/** Whether both components, and the third one they imply, are exact integers. */
export function isHexCoordinate(value: unknown): value is HexCoordinate {
  if (typeof value !== 'object' || value === null) return false;
  const { q, r } = value as Partial<Record<'q' | 'r', unknown>>;
  return (
    Number.isSafeInteger(q) &&
    Number.isSafeInteger(r) &&
    Number.isSafeInteger(Number(q) + Number(r))
  );
}

/** @throws RangeError when the components are not integers. */
export function hexCoordinate(q: number, r: number): HexCoordinate {
  // Adding 0 turns -0 into 0.
  const coordinate = { q: q + 0, r: r + 0 };
  if (!isHexCoordinate(coordinate)) {
    throw new RangeError(`Invalid hex coordinate (${String(q)}, ${String(r)}): expected integers`);
  }
  return coordinate;
}

export function hexKey({ q, r }: HexCoordinate): HexKey {
  return `${String(q)},${String(r)}`;
}

/** The inverse of `hexKey`. Returns undefined unless the text is exactly what `hexKey` produces. */
export function parseHexKey(key: string): HexCoordinate | undefined {
  const [q, r] = key.split(',').map(Number);
  const coordinate = { q, r };
  return isHexCoordinate(coordinate) && hexKey(coordinate) === key ? coordinate : undefined;
}

export function axialToCube({ q, r }: HexCoordinate): CubeCoordinate {
  return { x: q, y: 0 - q - r, z: r };
}

/** @throws RangeError when the components are not integers or do not add up to zero. */
export function cubeToAxial({ x, y, z }: CubeCoordinate): HexCoordinate {
  if (x + y + z !== 0) {
    throw new RangeError(
      `Invalid cube coordinate (${String(x)}, ${String(y)}, ${String(z)}): x + y + z must be 0`,
    );
  }
  return hexCoordinate(x, z);
}

export function hexEquals(a: HexCoordinate, b: HexCoordinate): boolean {
  return a.q === b.q && a.r === b.r;
}

/** Canonical order: by row (`r`), then by `q`. For `Array.prototype.sort`. */
export function compareHexes(a: HexCoordinate, b: HexCoordinate): number {
  return a.r - b.r || a.q - b.q;
}

export function addHexes(a: HexCoordinate, b: HexCoordinate): HexCoordinate {
  return { q: a.q + b.q, r: a.r + b.r };
}

export function subtractHexes(a: HexCoordinate, b: HexCoordinate): HexCoordinate {
  return { q: a.q - b.q, r: a.r - b.r };
}

export function hexNeighbor(coordinate: HexCoordinate, direction: HexDirection): HexCoordinate {
  return addHexes(coordinate, HEX_DIRECTIONS[direction]);
}

/** The six adjacent coordinates, in the order of `HEX_DIRECTIONS`. */
export function hexNeighbors(coordinate: HexCoordinate): HexCoordinate[] {
  return HEX_DIRECTIONS.map((offset) => addHexes(coordinate, offset));
}

/**
 * Geometric distance: steps between two coordinates when nothing is in the way. The length or cost
 * of an actual route comes from `findPath`.
 */
export function hexDistance(a: HexCoordinate, b: HexCoordinate): number {
  const { q, r } = subtractHexes(a, b);
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

/** Every coordinate at `radius` or less, including the centre, in canonical order. */
export function hexesInRadius(center: HexCoordinate, radius: number): HexCoordinate[] {
  assertRadius(radius);
  const result: HexCoordinate[] = [];
  for (let r = -radius; r <= radius; r += 1) {
    const last = Math.min(radius, radius - r);
    for (let q = Math.max(-radius, -radius - r); q <= last; q += 1) {
      result.push(addHexes(center, { q, r }));
    }
  }
  return result;
}

/**
 * Every coordinate at exactly `radius`, counter-clockwise from the east. Radius 1 is therefore
 * `hexNeighbors`, and radius 0 is the centre alone.
 */
export function hexRing(center: HexCoordinate, radius: number): HexCoordinate[] {
  assertRadius(radius);
  if (radius === 0) return [{ q: center.q, r: center.r }];

  const result: HexCoordinate[] = [];
  let current = addHexes(center, { q: radius, r: 0 });
  for (const direction of [2, 3, 4, 5, 0, 1] as const) {
    for (let step = 0; step < radius; step += 1) {
      result.push(current);
      current = hexNeighbor(current, direction);
    }
  }
  return result;
}

/**
 * The hexagon that contains a fractional axial coordinate.
 *
 * @throws RangeError when a component is not finite or is too large to be exact.
 */
export function roundHex(fractional: HexCoordinate): HexCoordinate {
  const s = -fractional.q - fractional.r;
  let q = Math.round(fractional.q);
  let r = Math.round(fractional.r);
  const roundedS = Math.round(s);

  // The three rounded components may not add up to zero. Recompute the least accurate one.
  const errorQ = Math.abs(q - fractional.q);
  const errorR = Math.abs(r - fractional.r);
  const errorS = Math.abs(roundedS - s);
  if (errorQ > errorR && errorQ > errorS) q = -r - roundedS;
  else if (errorR > errorS) r = -q - roundedS;

  return hexCoordinate(q, r);
}

/** Moves points that lie exactly between two hexagons always to the same side. */
const LINE_NUDGE = { q: 1e-6, r: 2e-6 };

/**
 * The hexagons on the straight line between two coordinates, both included. Consecutive ones are
 * adjacent, and the line from `b` to `a` is the reverse of the line from `a` to `b`.
 */
export function hexLine(a: HexCoordinate, b: HexCoordinate): HexCoordinate[] {
  const distance = hexDistance(a, b);
  const offset = subtractHexes(b, a);
  return Array.from({ length: distance + 1 }, (_, step) => {
    const fraction = distance === 0 ? 0 : step / distance;
    return addHexes(
      a,
      roundHex({
        q: offset.q * fraction + LINE_NUDGE.q,
        r: offset.r * fraction + LINE_NUDGE.r,
      }),
    );
  });
}

/** Every coordinate between two axial corners, both included. On screen it is a parallelogram. */
export function hexParallelogram(from: HexCoordinate, to: HexCoordinate): HexCoordinate[] {
  const result: HexCoordinate[] = [];
  for (let r = Math.min(from.r, to.r); r <= Math.max(from.r, to.r); r += 1) {
    for (let q = Math.min(from.q, to.q); q <= Math.max(from.q, to.q); q += 1) {
      result.push({ q, r });
    }
  }
  return result;
}

/**
 * Rows of equal length that form a rectangle on screen, with odd rows shifted half a hexagon to the
 * east. The first hexagon is (0, 0).
 */
export function hexRectangle(columns: number, rows: number): HexCoordinate[] {
  assertCount('columns', columns);
  assertCount('rows', rows);
  const result: HexCoordinate[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let column = 0; column < columns; column += 1) {
      result.push({ q: column - Math.floor(r / 2), r });
    }
  }
  return result;
}

function assertRadius(radius: number): void {
  assertCount('radius', radius);
}

function assertCount(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid ${name} ${String(value)}: expected a non-negative integer`);
  }
}
