import { describe, expect, it } from 'vitest';

import { applyDeadZone, applyRadialDeadZone } from './dead-zone.ts';

const zone = { inner: 0.2, outer: 0.9 };

describe('applyDeadZone', () => {
  it('ignores drift, ramps from zero and saturates', () => {
    expect(applyDeadZone(0.2, zone)).toBe(0);
    expect(applyDeadZone(0.21, zone)).toBeCloseTo(0.0143, 3);
    expect(applyDeadZone(0.55, zone)).toBeCloseTo(0.5);
    expect(applyDeadZone(0.95, zone)).toBe(1);
  });
});

describe('applyRadialDeadZone', () => {
  it('ignores drift in any direction', () => {
    expect(applyRadialDeadZone({ x: 0.14, y: -0.14 }, zone)).toEqual({ x: 0, y: 0 });
  });

  it('keeps the direction, even when one axis alone is inside the dead zone', () => {
    const { x, y } = applyRadialDeadZone({ x: 0.6, y: 0.1 }, zone);
    expect(y / x).toBeCloseTo(0.1 / 0.6);
  });

  it('never exceeds length 1, though square sticks report longer diagonals', () => {
    const { x, y } = applyRadialDeadZone({ x: 1, y: 1 }, zone);
    expect(Math.hypot(x, y)).toBeCloseTo(1);
  });
});
