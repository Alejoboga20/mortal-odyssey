import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFakeGamepad } from '../../test/fake-gamepad.ts';
import { DEFAULT_BINDINGS, mapGamepad } from '../bindings.ts';
import { DEFAULT_INPUT_CONFIG } from '../config.ts';
import type { InputAction } from '../types.ts';
import {
  canGamepadVibrate,
  gamepadDisplayName,
  gamepadFamily,
  getGamepadAvailability,
  normalizeGamepad,
  readGamepads,
  readGamepadState,
  vibrateGamepad,
  type StandardButton,
} from './gamepad.ts';

const sampleOf = ({ pad }: { pad: Gamepad }) =>
  mapGamepad(
    normalizeGamepad(readGamepadState(pad), DEFAULT_INPUT_CONFIG.deadZones),
    DEFAULT_BINDINGS.gamepad,
  );

describe('gamepad normalization and mapping', () => {
  it.each<[StandardButton, InputAction]>([
    ['FACE_BOTTOM', 'CONFIRM'],
    ['FACE_RIGHT', 'CANCEL'],
    ['DPAD_UP', 'NAVIGATE_UP'],
    ['DPAD_DOWN', 'NAVIGATE_DOWN'],
    ['DPAD_LEFT', 'NAVIGATE_LEFT'],
    ['DPAD_RIGHT', 'NAVIGATE_RIGHT'],
    ['START', 'MENU'],
    ['LEFT_BUMPER', 'PREVIOUS_TAB'],
    ['RIGHT_BUMPER', 'NEXT_TAB'],
  ])('maps %s to %s only', (button, action) => {
    const fake = createFakeGamepad(0);
    fake.held[button] = 1;
    const active = Object.entries(sampleOf(fake).actions).filter(([, value]) => value > 0);
    expect(active).toEqual([[action, 1]]);
  });

  it('reports sticks with y = up and lets the left one navigate', () => {
    const fake = createFakeGamepad(0);
    fake.axes = [0, -1, 1, 0];
    const { actions, analog } = sampleOf(fake);
    expect(analog.NAVIGATION).toEqual({ x: 0, y: 1 });
    expect(analog.SECONDARY).toEqual({ x: 1, y: -0 });
    expect(actions.NAVIGATE_UP).toBe(1);
    expect(actions.NAVIGATE_DOWN).toBe(0);
  });

  it('removes stick drift and keeps analog trigger values', () => {
    const fake = createFakeGamepad(0);
    fake.axes = [0.08, -0.1, 0.05, 0.05];
    fake.held.RIGHT_TRIGGER = 0.5;
    const { actions, analog } = sampleOf(fake);
    expect(analog.NAVIGATION).toEqual({ x: 0, y: 0 });
    expect(actions.PRIMARY_ACTION).toBeCloseTo(0.5);
  });

  it('treats missing controls as neutral', () => {
    const fake = createFakeGamepad(0, { buttonCount: 4 });
    fake.axes = [];
    const { actions, analog } = sampleOf(fake);
    expect(actions.MENU).toBe(0);
    expect(analog.SECONDARY).toEqual({ x: 0, y: 0 });
  });
});

describe('gamepadDisplayName', () => {
  it.each([
    ['Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)', 'Xbox 360 Controller'],
    ['DualSense (Vendor: 054c Product: 0ce6)', 'DualSense'],
    ['045e-028e-Microsoft X-Box 360 pad', 'Microsoft X-Box 360 pad'],
    ['', 'Unnamed controller'],
  ])('turns "%s" into "%s"', (id, name) => {
    expect(gamepadDisplayName(id)).toBe(name);
  });
});

describe('gamepadFamily', () => {
  it.each([
    ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'playstation'],
    ['054c-0ce6-DualSense Wireless Controller', 'playstation'],
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox'],
    ['Unknown pad', 'xbox'],
  ])('recognizes "%s" as %s', (id, family) => {
    expect(gamepadFamily(id)).toBe(family);
  });
});

describe('gamepad availability', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells a missing API from a blocked one, and reads no controllers in either case', () => {
    vi.stubGlobal('navigator', {});
    expect(getGamepadAvailability()).toBe('unsupported');
    expect(readGamepads()).toEqual([]);

    const getGamepads = () => {
      throw new DOMException('Disallowed by permissions policy', 'SecurityError');
    };
    vi.stubGlobal('navigator', { getGamepads });
    expect(getGamepadAvailability()).toBe('blocked');
    expect(readGamepads()).toEqual([]);
  });
});

describe('vibration', () => {
  const vibration = { durationMs: 200, strong: 0.5, weak: 1 };

  it('plays a dual-rumble effect', async () => {
    const fake = createFakeGamepad(0);
    expect(canGamepadVibrate(fake.pad)).toBe(true);
    await expect(vibrateGamepad(fake.pad, vibration)).resolves.toBe(true);
    expect(fake.playEffect).toHaveBeenCalledWith('dual-rumble', {
      duration: 200,
      strongMagnitude: 0.5,
      weakMagnitude: 1,
    });
  });

  it('reports false without an actuator, without the effect, or when refused', async () => {
    const without = createFakeGamepad(0, { canVibrate: false });
    expect(canGamepadVibrate(without.pad)).toBe(false);
    await expect(vibrateGamepad(without.pad, vibration)).resolves.toBe(false);

    const triggersOnly = createFakeGamepad(0);
    Object.assign(triggersOnly.pad.vibrationActuator, { effects: ['trigger-rumble'] });
    expect(canGamepadVibrate(triggersOnly.pad)).toBe(false);

    const refusing = createFakeGamepad(0);
    refusing.playEffect.mockRejectedValue(new DOMException('hidden', 'InvalidStateError'));
    await expect(vibrateGamepad(refusing.pad, vibration)).resolves.toBe(false);
  });
});
