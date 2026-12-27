import { describe, expect, it } from 'vitest';

import { motionSeconds, pointOnWay, spreadOnTile } from './token-motion.ts';

const A = { x: 0, y: 0, z: 0 };
const B = { x: 2, y: 1, z: 0 };
const C = { x: 2, y: 1, z: 3 };

describe('pointOnWay', () => {
  it('passes the middle of every tile and ends exactly in the last one', () => {
    const total = motionSeconds([A, B, C]);
    expect(pointOnWay([A, B, C], 0)).toEqual(A);
    const middle = pointOnWay([A, B, C], total / 2);
    expect(middle?.x).toBeCloseTo(2);
    expect(middle?.y).toBeCloseTo(1);
    expect(pointOnWay([A, B, C], total)).toBe(C);
    expect(pointOnWay([A, B, C], Infinity)).toBe(C);
  });

  it('stands still on one tile, and is nowhere without any', () => {
    expect(motionSeconds([A])).toBe(0);
    expect(pointOnWay([A], 0)).toBe(A);
    expect(pointOnWay([], 0)).toBeUndefined();
  });
});

describe('spreadOnTile', () => {
  it('centres a single token and separates several', () => {
    expect(spreadOnTile(0, 1)).toEqual({ x: 0, z: 0 });
    const places = [0, 1, 2, 3].map((index) => spreadOnTile(index, 4));
    expect(new Set(places.map(({ x, z }) => `${x.toFixed(2)},${z.toFixed(2)}`)).size).toBe(4);
  });
});
