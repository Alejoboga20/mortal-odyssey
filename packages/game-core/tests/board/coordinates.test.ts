import { describe, expect, it } from 'vitest';

import {
  addHexes,
  axialToCube,
  compareHexes,
  cubeToAxial,
  elevationToWorldY,
  HEX_DIRECTIONS,
  hexCoordinate,
  hexDistance,
  hexEquals,
  hexesInRadius,
  hexKey,
  hexLine,
  hexNeighbor,
  hexNeighbors,
  hexParallelogram,
  hexRectangle,
  hexRing,
  hexToWorld,
  isHexCoordinate,
  parseHexKey,
  roundHex,
  subtractHexes,
  worldToHex,
} from '../../src/index.js';
import { keysOf, randomHex, seededRandom } from './helpers.js';

const ORIGIN = { q: 0, r: 0 };

/** Pairs of coordinates, half of them negative on average. */
const randomPairs = (() => {
  const random = seededRandom(1);
  return Array.from({ length: 300 }, () => [randomHex(random, 40), randomHex(random, 40)] as const);
})();

describe('axial and cube coordinates', () => {
  it('converts in both directions and keeps the invariant', () => {
    expect(axialToCube({ q: 2, r: -5 })).toEqual({ x: 2, y: 3, z: -5 });
    expect(axialToCube(ORIGIN)).toEqual({ x: 0, y: 0, z: 0 });
    for (const [hex] of randomPairs) {
      const cube = axialToCube(hex);
      expect(cube.x + cube.y + cube.z).toBe(0);
      expect(cubeToAxial(cube)).toEqual(hex);
    }
  });

  it('rejects cube coordinates that break the invariant or are not integers', () => {
    expect(() => cubeToAxial({ x: 1, y: 1, z: 1 })).toThrow(RangeError);
    expect(() => cubeToAxial({ x: 0.5, y: -0.5, z: 0 })).toThrow(RangeError);
    expect(() => cubeToAxial({ x: NaN, y: 0, z: 0 })).toThrow(RangeError);
  });

  it('validates coordinates', () => {
    expect(hexCoordinate(-3, 4)).toEqual({ q: -3, r: 4 });
    expect(hexCoordinate(-0, 0)).toEqual(ORIGIN);
    expect(() => hexCoordinate(1.5, 0)).toThrow(RangeError);
    expect(() => hexCoordinate(0, Infinity)).toThrow(RangeError);
    for (const invalid of [
      null,
      undefined,
      'x',
      {},
      { q: 1 },
      { q: '1', r: 1 },
      { q: NaN, r: 0 },
    ]) {
      expect(isHexCoordinate(invalid)).toBe(false);
    }
    const { MAX_SAFE_INTEGER } = Number;
    expect(isHexCoordinate({ q: MAX_SAFE_INTEGER, r: MAX_SAFE_INTEGER })).toBe(false);
  });

  it('compares, adds and subtracts', () => {
    expect(hexEquals({ q: -1, r: 2 }, { q: -1, r: 2 })).toBe(true);
    expect(hexEquals({ q: -1, r: 2 }, { q: 2, r: -1 })).toBe(false);
    for (const [a, b] of randomPairs) {
      expect(subtractHexes(addHexes(a, b), b)).toEqual(a);
    }
  });
});

describe('identifiers', () => {
  it('round-trips', () => {
    expect(hexKey({ q: 3, r: -1 })).toBe('3,-1');
    expect(hexKey({ q: -0, r: 0 })).toBe('0,0');
    for (const [hex] of randomPairs) expect(parseHexKey(hexKey(hex))).toEqual(hex);
  });

  it.each(['', ',', '1', '1,', '1,2,3', '1, 2', '01,2', '-0,0', '1.5,0', '1e3,0', 'a,b', '+1,0'])(
    'rejects %j',
    (key) => {
      expect(parseHexKey(key)).toBeUndefined();
    },
  );
});

describe('neighbours', () => {
  it('lists the six adjacent coordinates in the order of the directions', () => {
    expect(keysOf(hexNeighbors({ q: -2, r: 1 }))).toEqual([
      '-1,1',
      '-1,0',
      '-2,0',
      '-3,1',
      '-3,2',
      '-2,2',
    ]);
    expect(hexNeighbor({ q: -2, r: 1 }, 4)).toEqual({ q: -3, r: 2 });
  });

  it('has opposite directions three positions apart', () => {
    HEX_DIRECTIONS.forEach((direction, index) => {
      const opposite = HEX_DIRECTIONS[(index + 3) % 6];
      expect(opposite && addHexes(direction, opposite)).toEqual(ORIGIN);
    });
  });
});

describe('distance', () => {
  it('counts steps', () => {
    expect(hexDistance(ORIGIN, { q: 3, r: -1 })).toBe(3);
    expect(hexDistance(ORIGIN, { q: 2, r: 2 })).toBe(4);
    expect(hexDistance({ q: -4, r: 1 }, { q: -4, r: 1 })).toBe(0);
  });

  it('is symmetric, and satisfies the triangle inequality', () => {
    for (const [a, b] of randomPairs) {
      expect(hexDistance(a, b)).toBe(hexDistance(b, a));
      expect(hexDistance(a, b)).toBeLessThanOrEqual(
        hexDistance(a, ORIGIN) + hexDistance(ORIGIN, b),
      );
    }
  });
});

describe('areas', () => {
  const center = { q: -2, r: 5 };

  it.each([0, 1, 2, 5])('has the right tiles for radius %i', (radius) => {
    const area = hexesInRadius(center, radius);
    expect(new Set(keysOf(area)).size).toBe(3 * radius * (radius + 1) + 1);
    expect(area).toHaveLength(3 * radius * (radius + 1) + 1);
    expect(area.every((hex) => hexDistance(hex, center) <= radius)).toBe(true);
    expect([...area].sort(compareHexes)).toEqual(area);

    const ring = hexRing(center, radius);
    expect(new Set(keysOf(ring)).size).toBe(radius === 0 ? 1 : 6 * radius);
    expect(ring).toHaveLength(radius === 0 ? 1 : 6 * radius);
    expect(ring.every((hex) => hexDistance(hex, center) === radius)).toBe(true);
  });

  it('orders rings like the neighbours', () => {
    expect(hexRing(center, 1)).toEqual(hexNeighbors(center));
  });

  it.each([-1, 1.5, NaN, Infinity])('rejects radius %d', (radius) => {
    expect(() => hexesInRadius(center, radius)).toThrow(RangeError);
    expect(() => hexRing(center, radius)).toThrow(RangeError);
  });

  it('builds parallelograms from any two corners', () => {
    const area = hexParallelogram({ q: 1, r: -1 }, { q: -1, r: 0 });
    expect(keysOf(area)).toEqual(['-1,-1', '0,-1', '1,-1', '-1,0', '0,0', '1,0']);
  });

  it('builds rectangles whose rows stay aligned on screen', () => {
    const area = hexRectangle(3, 4);
    expect(area).toHaveLength(12);
    const rowStarts = [0, 3, 6, 9].map((index) => hexToWorld(area[index] ?? ORIGIN, 1).x);
    const half = Math.sqrt(3) / 2;
    rowStarts.forEach((x, row) => {
      expect(x).toBeCloseTo(row % 2 === 0 ? 0 : half);
    });
    expect(hexRectangle(0, 4)).toEqual([]);
    expect(() => hexRectangle(-1, 4)).toThrow(RangeError);
  });
});

describe('rounding', () => {
  it('finds the hexagon that contains a point', () => {
    expect(roundHex({ q: 0.2, r: -0.1 })).toEqual(ORIGIN);
    expect(roundHex({ q: -2.9, r: 1.1 })).toEqual({ q: -3, r: 1 });
    // Rounding each component would give (1, 1), which is farther away.
    expect(roundHex({ q: 0.6, r: 0.55 })).toEqual({ q: 1, r: 0 });
  });

  it('always gives the nearest centre', () => {
    const random = seededRandom(2);
    for (let index = 0; index < 500; index += 1) {
      const point = { q: random() * 20 - 10, r: random() * 20 - 10 };
      const distanceTo = (hex: { q: number; r: number }) => {
        const a = hexToWorld(point, 1);
        const b = hexToWorld(hex, 1);
        return Math.hypot(a.x - b.x, a.z - b.z);
      };
      const rounded = roundHex(point);
      const nearest = Math.min(...hexesInRadius(rounded, 2).map(distanceTo));
      expect(distanceTo(rounded)).toBeCloseTo(nearest, 10);
    }
  });

  it('rejects points that are not finite', () => {
    expect(() => roundHex({ q: NaN, r: 0 })).toThrow(RangeError);
    expect(() => roundHex({ q: Infinity, r: 0 })).toThrow(RangeError);
  });
});

describe('lines', () => {
  it('goes straight along an axis', () => {
    expect(keysOf(hexLine({ q: -1, r: 2 }, { q: 2, r: 2 }))).toEqual(['-1,2', '0,2', '1,2', '2,2']);
    expect(hexLine({ q: 4, r: 4 }, { q: 4, r: 4 })).toEqual([{ q: 4, r: 4 }]);
  });

  it('is connected, as short as possible, and the same in both directions', () => {
    for (const [a, b] of randomPairs) {
      const line = hexLine(a, b);
      expect(line).toHaveLength(hexDistance(a, b) + 1);
      expect(line[0]).toEqual(a);
      expect(line.at(-1)).toEqual(b);
      for (const [index, hex] of line.slice(1).entries()) {
        expect(hexDistance(line[index] ?? hex, hex)).toBe(1);
      }
      expect(hexLine(b, a).reverse()).toEqual(line);
    }
  });
});

describe('world space', () => {
  it('places pointy-top hexagons on the X/Z plane', () => {
    expect(hexToWorld(ORIGIN, 2)).toEqual({ x: 0, z: 0 });
    expect(hexToWorld({ q: 1, r: 0 }, 2).x).toBeCloseTo(2 * Math.sqrt(3));
    expect(hexToWorld({ q: 0, r: 1 }, 2).x).toBeCloseTo(Math.sqrt(3));
    expect(hexToWorld({ q: 0, r: 1 }, 2).z).toBe(3);
  });

  it('puts the six neighbours at the same distance, counter-clockwise from the east', () => {
    hexNeighbors(ORIGIN).forEach((hex, index) => {
      const { x, z } = hexToWorld(hex, 1);
      expect(Math.hypot(x, z)).toBeCloseTo(Math.sqrt(3));
      // Seen from above, with Z towards the viewer.
      const degrees = (Math.atan2(-z, x) * 180) / Math.PI;
      expect((degrees + 360) % 360).toBeCloseTo(index * 60);
    });
  });

  it.each([0.1, 1, 37.5])('round-trips with size %d, also away from the centre', (size) => {
    const random = seededRandom(3);
    // Points closer than the inner radius (size * √3 / 2) are always inside.
    const reach = size * 0.86;
    for (const [hex] of randomPairs) {
      const center = hexToWorld(hex, size);
      expect(worldToHex(center, size)).toEqual(hex);
      const angle = random() * 2 * Math.PI;
      const point = {
        x: center.x + Math.cos(angle) * reach,
        z: center.z + Math.sin(angle) * reach,
      };
      expect(worldToHex(point, size)).toEqual(hex);
    }
  });

  it('maps elevation linearly', () => {
    expect(elevationToWorldY(-2, 0.5)).toBe(-1);
  });

  it.each([0, -1, NaN, Infinity])('rejects hex size %d', (size) => {
    expect(() => hexToWorld(ORIGIN, size)).toThrow(RangeError);
    expect(() => worldToHex({ x: 0, z: 0 }, size)).toThrow(RangeError);
  });
});
