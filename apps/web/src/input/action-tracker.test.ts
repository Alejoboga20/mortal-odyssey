import { beforeEach, describe, expect, it } from 'vitest';

import { ActionTracker, combineReaders } from './action-tracker.ts';
import { DEFAULT_INPUT_CONFIG } from './config.ts';
import type { InputAction, InputSample } from './types.ts';

const sample = (actions: Partial<Record<InputAction, number>>): InputSample => ({
  actions,
  analog: {},
});
const types = (changes: { type: string }[]) => changes.map(({ type }) => type);

describe('ActionTracker', () => {
  let tracker: ActionTracker;
  beforeEach(() => {
    tracker = new ActionTracker(DEFAULT_INPUT_CONFIG);
  });

  it('goes through pressed, held, released and idle, reporting each edge once', () => {
    const down = sample({ CONFIRM: 1 });
    expect(types(tracker.update(down, 0))).toEqual(['pressed']);
    expect(tracker.phase('CONFIRM')).toBe('pressed');

    for (let now = 16; now < 3_000; now += 16) expect(tracker.update(down, now)).toEqual([]);
    expect(tracker.phase('CONFIRM')).toBe('held');
    expect(tracker.isTriggered('CONFIRM')).toBe(false);

    expect(types(tracker.update(sample({}), 3_000))).toEqual(['released']);
    expect(tracker.phase('CONFIRM')).toBe('released');
    expect(tracker.update(sample({}), 3_016)).toEqual([]);
    expect(tracker.phase('CONFIRM')).toBe('idle');
  });

  it('repeats navigation after a delay and then at an interval', () => {
    const down = sample({ NAVIGATE_DOWN: 1 });
    tracker.update(down, 0);
    expect(tracker.update(down, 399)).toEqual([]);
    expect(types(tracker.update(down, 400))).toEqual(['repeated']);
    expect(tracker.isTriggered('NAVIGATE_DOWN')).toBe(true);
    expect(tracker.phase('NAVIGATE_DOWN')).toBe('held');
    expect(tracker.update(down, 519)).toEqual([]);
    expect(tracker.isTriggered('NAVIGATE_DOWN')).toBe(false);
    expect(types(tracker.update(down, 520))).toEqual(['repeated']);
  });

  it('repeats once, not in a burst, after the page stalls', () => {
    const down = sample({ NAVIGATE_DOWN: 1 });
    tracker.update(down, 0);
    expect(types(tracker.update(down, 5_000))).toEqual(['repeated']);
    expect(tracker.update(down, 5_016)).toEqual([]);
  });

  it('uses the configured repeat settings', () => {
    tracker = new ActionTracker({
      ...DEFAULT_INPUT_CONFIG,
      repeat: { actions: ['NEXT_TAB'], initialDelayMs: 50, intervalMs: 10 },
    });
    const down = sample({ NEXT_TAB: 1, NAVIGATE_UP: 1 });
    tracker.update(down, 0);
    expect(tracker.update(down, 50)).toEqual([{ action: 'NEXT_TAB', type: 'repeated', value: 1 }]);
  });

  it('does not flicker while an analog control rests near the threshold', () => {
    expect(types(tracker.update(sample({ PRIMARY_ACTION: 0.61 }), 0))).toEqual(['pressed']);
    expect(tracker.update(sample({ PRIMARY_ACTION: 0.55 }), 16)).toEqual([]);
    expect(tracker.value('PRIMARY_ACTION')).toBe(0.55);
    expect(types(tracker.update(sample({ PRIMARY_ACTION: 0.4 }), 32))).toEqual(['released']);
    expect(tracker.update(sample({ PRIMARY_ACTION: 0.55 }), 48)).toEqual([]);
  });

  it('releaseAll ends actions and ignores controls until they are let go', () => {
    const down = sample({ CONFIRM: 1 });
    tracker.update(down, 0);
    expect(types(tracker.releaseAll())).toEqual(['released']);
    expect(tracker.phase('CONFIRM')).toBe('idle');
    expect(tracker.update(down, 16)).toEqual([]);
    expect(tracker.wouldPress('CONFIRM', down)).toBe(false);
    tracker.update(sample({}), 32);
    expect(types(tracker.update(down, 48))).toEqual(['pressed']);
  });
});

describe('combineReaders', () => {
  it('lets the strongest input win', () => {
    const first = new ActionTracker(DEFAULT_INPUT_CONFIG);
    const second = new ActionTracker(DEFAULT_INPUT_CONFIG);
    const combined = combineReaders(() => [first, second]);
    first.update({ actions: { MENU: 1 }, analog: { NAVIGATION: { x: 0.2, y: 0 } } }, 0);
    first.update({ actions: { MENU: 1 }, analog: { NAVIGATION: { x: 0.2, y: 0 } } }, 16);
    second.update({ actions: { MENU: 1 }, analog: { NAVIGATION: { x: 0, y: -1 } } }, 16);

    expect(combined.phase('MENU')).toBe('pressed');
    expect(combined.isActive('MENU')).toBe(true);
    expect(combined.isTriggered('MENU')).toBe(true);
    expect(combined.value('MENU')).toBe(1);
    expect(combined.analog('NAVIGATION')).toEqual({ x: 0, y: -1 });
    expect(combined.phase('CANCEL')).toBe('idle');
  });
});
