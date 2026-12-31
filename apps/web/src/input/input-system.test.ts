import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeGamepad, installFakeInput, type FakeGamepad } from '../test/fake-gamepad.ts';
import { InputSystem, KEYBOARD_MOUSE_ID } from './input-system.ts';
import type { ActionEvent } from './types.ts';

let browser: ReturnType<typeof installFakeInput>;
let input: InputSystem;
let stop: () => void;
let events: ActionEvent[];

beforeEach(() => {
  browser = installFakeInput();
  input = new InputSystem();
  events = [];
  input.onAction((event) => events.push(event));
  stop = input.start();
  input.setJoiningEnabled(true);
});
afterEach(() => {
  stop();
});

const state = () => input.store.getState();
const slots = () => Object.values(state().assignments).map((entry) => entry?.deviceId ?? null);
const log = () => events.map(({ player, action, type }) => `${player ?? '-'} ${action} ${type}`);

function press(fake: FakeGamepad) {
  fake.held.FACE_BOTTOM = 1;
  browser.frame();
  fake.held = {};
  browser.frame();
}

function join(index: number, id?: string): FakeGamepad {
  const fake = createFakeGamepad(index, id === undefined ? {} : { id });
  browser.plug(fake);
  press(fake);
  return fake;
}

describe('joining', () => {
  it('gives four identical controllers four slots', () => {
    [0, 1, 2, 3].forEach((index) => join(index));
    expect(slots()).toEqual(['gamepad-1', 'gamepad-2', 'gamepad-3', 'gamepad-4']);
  });

  it('uses up the press that joins', () => {
    join(0);
    expect(events).toEqual([]);
  });

  it('does not join a device twice', () => {
    const fake = join(0);
    press(fake);
    expect(slots()).toEqual(['gamepad-1', null, null, null]);
    expect(log()).toEqual(['1 CONFIRM pressed', '1 CONFIRM released']);
  });

  it('is off by default', () => {
    input.setJoiningEnabled(false);
    join(0);
    expect(slots()).toEqual([null, null, null, null]);
    expect(log()).toEqual(['- CONFIRM pressed', '- CONFIRM released']);
  });

  it('works for keyboard and mouse', () => {
    fireEvent.keyDown(document.body, { code: 'Enter' });
    browser.frame();
    expect(slots()).toEqual([KEYBOARD_MOUSE_ID, null, null, null]);
  });

  it('honours a chosen slot once', () => {
    input.setJoinTarget(3);
    join(0);
    join(1);
    expect(slots()).toEqual(['gamepad-2', null, 'gamepad-1', null]);
    expect(state().joinTarget).toBeNull();
  });
});

describe('players', () => {
  it('keeps four controllers independent and simultaneous', () => {
    const [a, b, c, d] = [join(0), join(1), join(2), join(3)];
    a.held.FACE_BOTTOM = 1;
    b.held.FACE_RIGHT = 1;
    c.axes = [1, 0, 0, 0];
    d.held.RIGHT_TRIGGER = 0.5;
    browser.frame();

    expect(input.player(1).phase('CONFIRM')).toBe('pressed');
    expect(input.player(2).phase('CONFIRM')).toBe('idle');
    expect(input.player(2).phase('CANCEL')).toBe('pressed');
    expect(input.player(3).analog('NAVIGATION').x).toBe(1);
    expect(input.player(4).analog('NAVIGATION').x).toBe(0);
    expect(input.player(4).value('PRIMARY_ACTION')).toBeCloseTo(0.5);
    expect(input.application.isActive('CANCEL')).toBe(true);
  });

  it('ends actions for the player who started them when a device moves', () => {
    const fake = join(0);
    fake.held.FACE_RIGHT = 1;
    browser.frame();
    input.assignDevice(2, 'gamepad-1');
    browser.frame();
    expect(log()).toEqual(['1 CANCEL pressed', '1 CANCEL released']);
    expect(input.player(2).isActive('CANCEL')).toBe(false);

    fake.held = {};
    browser.frame();
    fake.held.FACE_RIGHT = 1;
    browser.frame();
    expect(log().at(-1)).toBe('2 CANCEL pressed');
  });

  it('does not carry a pushed stick over to the next player', () => {
    const fake = join(0);
    fake.axes = [1, 0, 0, 0];
    browser.frame();
    input.assignDevice(2, 'gamepad-1');
    browser.frame();
    expect(input.player(2).analog('NAVIGATION').x).toBe(0);
    fake.axes = [0, 0, 0, 0];
    browser.frame();
    fake.axes = [1, 0, 0, 0];
    browser.frame();
    expect(input.player(2).analog('NAVIGATION').x).toBe(1);
  });

  it('gives readers that follow the slot', () => {
    const second = input.player(2);
    const fake = join(0);
    input.assignDevice(2, 'gamepad-1');
    browser.frame();
    fake.held.FACE_RIGHT = 1;
    browser.frame();
    expect(second.isActive('CANCEL')).toBe(true);
    input.assignDevice(3, 'gamepad-1');
    expect(second.isActive('CANCEL')).toBe(false);
  });

  it('is neutral after unassigning', () => {
    const fake = join(0);
    input.unassignSlot(1);
    fake.axes = [1, 0, 0, 0];
    browser.frame();
    expect(input.player(1).analog('NAVIGATION')).toEqual({ x: 0, y: 0 });
  });

  it('ignores unknown devices', () => {
    input.assignDevice(1, 'gamepad-9');
    expect(slots()).toEqual([null, null, null, null]);
  });
});

describe('listeners that change assignments', () => {
  it('see every press before its release, in the same order', () => {
    const fake = join(0);
    const later: string[] = [];
    input.onAction(({ action, type }) => {
      if (action === 'CONFIRM' && type === 'pressed') input.unassignSlot(1);
    });
    input.onAction(({ player, action, type }) => later.push(`${player ?? '-'} ${action} ${type}`));
    fake.held = { FACE_BOTTOM: 1, FACE_RIGHT: 1 };
    browser.frame();
    expect(later).toEqual([
      '1 CONFIRM pressed',
      '1 CANCEL pressed',
      '1 CONFIRM released',
      '1 CANCEL released',
    ]);
    expect(log()).toEqual(later);
  });

  it('do not have their change overwritten', () => {
    const fake = join(0);
    join(1);
    input.onAction(({ type }) => {
      if (type === 'released') input.unassignSlot(2);
    });
    fake.held.FACE_RIGHT = 1;
    browser.frame();
    input.assignDevice(3, 'gamepad-1');
    expect(slots()).toEqual([null, null, 'gamepad-1', null]);
  });

  it('added during an event do not receive that event', () => {
    const fake = join(0);
    const added = vi.fn();
    input.onAction(({ type }) => {
      if (type === 'pressed') input.onAction(added);
    });
    fake.held.FACE_RIGHT = 1;
    browser.frame();
    expect(added).not.toHaveBeenCalled();
  });
});

describe('disconnection', () => {
  it('releases held actions and reserves the slot', () => {
    const fake = join(0);
    fake.held.FACE_RIGHT = 1;
    fake.axes = [1, 0, 0, 0];
    browser.frame();
    browser.unplug(fake);

    expect(log().at(-1)).toMatch(/^1 .* released$/);
    expect(input.player(1).isActive('CANCEL')).toBe(false);
    expect(input.player(1).analog('NAVIGATION')).toEqual({ x: 0, y: 0 });
    expect(state().devices.map(({ id }) => id)).toEqual([KEYBOARD_MOUSE_ID]);
    expect(slots()[0]).toBe('gamepad-1');
  });

  it('is also noticed without an event', () => {
    join(0);
    browser.pads[0] = null;
    browser.frame();
    expect(state().devices).toHaveLength(1);
  });

  it('never matches a reconnected controller by index or name, but by joining', () => {
    const fake = join(0);
    join(1);
    browser.unplug(fake);
    const returned = createFakeGamepad(0);
    browser.plug(returned);
    browser.frame();
    expect(slots()).toEqual(['gamepad-1', 'gamepad-2', null, null]);
    expect(state().devices.map(({ id }) => id)).toContain('gamepad-3');

    press(returned);
    expect(slots()).toEqual(['gamepad-3', 'gamepad-2', null, null]);
  });

  it('notices a controller replaced on the same index between two frames', () => {
    const fake = join(0);
    browser.unplug(fake);
    browser.plug(createFakeGamepad(0));
    expect(state().devices.map(({ id }) => id)).toEqual([KEYBOARD_MOUSE_ID, 'gamepad-2']);
  });

  it('does not let the keyboard take the slot of a disconnected controller', () => {
    browser.unplug(join(0));
    fireEvent.keyDown(document.body, { code: 'Enter' });
    browser.frame();
    expect(slots()).toEqual(['gamepad-1', KEYBOARD_MOUSE_ID, null, null]);
  });
});

describe('unsupported mappings', () => {
  it('offers raw input but no actions', () => {
    const fake = createFakeGamepad(0, { mapping: '' });
    browser.plug(fake);
    press(fake);
    expect(slots()).toEqual([null, null, null, null]);
    fake.held.FACE_BOTTOM = 1;
    browser.frame();
    expect(events).toEqual([]);
    expect(state().devices[1]).toMatchObject({ hasStandardMapping: false });
    expect(input.readRaw('gamepad-1')).toMatchObject({ kind: 'gamepad' });
  });
});

describe('focus', () => {
  it('releases input on blur and ignores buttons still held on return', () => {
    const fake = join(0);
    fake.held.FACE_RIGHT = 1;
    browser.frame();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    window.dispatchEvent(new Event('blur'));
    browser.frame();
    expect(log()).toEqual(['1 CANCEL pressed', '1 CANCEL released']);
    expect(state().isListening).toBe(false);

    vi.mocked(document.hasFocus).mockReturnValue(true);
    browser.frame();
    expect(state().isListening).toBe(true);
    expect(log()).toHaveLength(2);
  });

  it('forgets held keys, whose release goes to another window', () => {
    input.assignDevice(1, KEYBOARD_MOUSE_ID);
    browser.frame();
    fireEvent.keyDown(document.body, { code: 'KeyW' });
    browser.frame();
    expect(input.player(1).isActive('NAVIGATE_UP')).toBe(true);
    window.dispatchEvent(new Event('blur'));
    browser.frame();
    expect(input.player(1).isActive('NAVIGATE_UP')).toBe(false);
  });
});

describe('lifecycle', () => {
  it('shares one loop between callers and ends it with the last', async () => {
    const stopSecond = input.start();
    expect(browser.frames.size).toBe(1);
    stopSecond();
    stopSecond();
    expect(browser.frames.size).toBe(1);
    stop();
    await Promise.resolve();
    expect(browser.frames.size).toBe(0);
  });

  it('keeps controllers and held buttons when one screen replaces another', async () => {
    const fake = join(0);
    fake.held.FACE_BOTTOM = 1;
    browser.frame();
    stop();
    stop = input.start();
    await Promise.resolve();
    browser.frame();
    expect(state().devices.map(({ id }) => id)).toContain('gamepad-1');
    expect(log()).toEqual(['1 CONFIRM pressed']);
    expect(browser.frames.size).toBe(1);
  });

  it('removes its listeners', async () => {
    stop();
    await Promise.resolve();
    browser.plug(createFakeGamepad(0));
    fireEvent.keyDown(document.body, { code: 'Enter' });
    expect(state().devices).toHaveLength(1);
    stop = input.start();
    browser.pads[0] = null;
    browser.frame();
    expect(slots()).toEqual([null, null, null, null]);
  });

  it('does not write to the observed state on every frame', () => {
    const fake = join(0);
    const observer = vi.fn();
    input.store.subscribe(observer);
    for (let step = 0; step < 50; step += 1) {
      fake.axes = [step / 50, 0, 0, 0];
      browser.frame();
    }
    expect(observer).not.toHaveBeenCalled();
  });
});

describe('vibration', () => {
  it('reaches the controller of that player only', async () => {
    const first = join(0);
    const second = join(1);
    const vibration = { durationMs: 100, strong: 1, weak: 1 };
    await expect(input.vibrate(2, vibration)).resolves.toBe(true);
    expect(second.playEffect).toHaveBeenCalledOnce();
    expect(first.playEffect).not.toHaveBeenCalled();
    await expect(input.vibrate(3, vibration)).resolves.toBe(false);
  });
});

describe('actions of the interface', () => {
  it('gives X and Y actions of their own, next to those they share with the triggers', () => {
    const fake = join(0);
    fake.held = { FACE_LEFT: 1 };
    browser.frame();
    expect(log().sort()).toEqual(['1 CONTEXT_ACTION pressed', '1 PRIMARY_ACTION pressed']);
    events = [];
    fake.held = { FACE_TOP: 1 };
    browser.frame();
    expect(log()).toContain('1 OPEN_INVENTORY pressed');
    fake.held = { LEFT_TRIGGER: 1, RIGHT_TRIGGER: 1 };
    events = [];
    browser.frame();
    expect(log().filter((entry) => /CONTEXT|INVENTORY/.test(entry))).toEqual([
      '1 OPEN_INVENTORY released',
    ]);
  });
});

describe('interrupt', () => {
  it('ends what is held, and ignores it until it is let go', () => {
    const fake = join(0);
    fake.held = { FACE_BOTTOM: 1 };
    browser.frame();
    input.interrupt();
    expect(log()).toEqual(['1 CONFIRM pressed', '1 CONFIRM released']);
    for (let step = 0; step < 20; step += 1) browser.frame(50);
    expect(log()).toHaveLength(2);
    expect(input.player(1).isActive('CONFIRM')).toBe(false);
    press(fake);
    press(fake);
    expect(log().filter((entry) => entry === '1 CONFIRM pressed')).toHaveLength(2);
  });
});
