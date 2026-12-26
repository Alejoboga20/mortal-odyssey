import { describe, expect, it } from 'vitest';

import {
  assign,
  findSlot,
  findSlotToJoin,
  NO_ASSIGNMENTS,
  unassign,
  type Assignments,
} from './player-assignments.ts';
import type { LocalPlayerSlot } from './types.ts';

const device = (deviceId: string) => ({ deviceId, deviceName: deviceId });
const build = (entries: [LocalPlayerSlot, string][]) =>
  entries.reduce<Assignments>(
    (assignments, [slot, id]) => assign(assignments, slot, device(id)),
    NO_ASSIGNMENTS,
  );

describe('assign', () => {
  it('never leaves a device in two slots', () => {
    const moved = assign(build([[1, 'a']]), 3, device('a'));
    expect(moved).toEqual({ 1: null, 2: null, 3: device('a'), 4: null });
  });

  it('swaps two players', () => {
    const start = build([
      [1, 'a'],
      [2, 'b'],
    ]);
    expect(assign(start, 1, device('b'))).toMatchObject({ 1: device('b'), 2: device('a') });
  });

  it('replaces the device of an occupied slot', () => {
    const replaced = assign(build([[1, 'a']]), 1, device('c'));
    expect(findSlot(replaced, 'a')).toBeNull();
    expect(findSlot(replaced, 'c')).toBe(1);
  });
});

describe('unassign', () => {
  it('empties only that slot', () => {
    const start = build([
      [1, 'a'],
      [2, 'b'],
    ]);
    expect(unassign(start, 1)).toEqual({ ...NO_ASSIGNMENTS, 2: device('b') });
  });
});

describe('findSlotToJoin', () => {
  const start = build([
    [1, 'a'],
    [3, 'gone'],
  ]);
  const isConnected = (id: string) => id !== 'gone';

  it('prefers a slot waiting for its controller, if it may be reclaimed', () => {
    expect(findSlotToJoin(start, isConnected, true)).toBe(3);
    expect(findSlotToJoin(start, isConnected, false)).toBe(2);
  });

  it('finds nothing when every slot is taken', () => {
    const full = build([
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
      [4, 'd'],
    ]);
    expect(findSlotToJoin(full, isConnected, true)).toBeNull();
  });
});
