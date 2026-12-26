import { vi, type Mock } from 'vitest';

import { STANDARD_BUTTONS, type StandardButton } from '../input/adapters/gamepad.ts';

/** A simulated controller. Change `held` and `axes` to operate it. */
export interface FakeGamepad {
  pad: Gamepad;
  held: Partial<Record<StandardButton, number>>;
  axes: number[];
  playEffect: Mock<(type: string, params: object) => Promise<GamepadHapticsResult>>;
}

interface Options {
  id?: string;
  mapping?: GamepadMappingType;
  canVibrate?: boolean;
  /** Fewer than 17 simulates a controller without some controls. */
  buttonCount?: number;
}

export function createFakeGamepad(index: number, options: Options = {}): FakeGamepad {
  const {
    id = 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)',
    mapping = 'standard',
    canVibrate = true,
    buttonCount = 17,
  } = options;
  const fake: FakeGamepad = {
    held: {},
    axes: [0, 0, 0, 0],
    playEffect: vi.fn(() => Promise.resolve('complete' as const)),
    pad: {
      id,
      index,
      mapping,
      connected: true,
      timestamp: 0,
      get axes() {
        return fake.axes;
      },
      get buttons() {
        return STANDARD_BUTTONS.slice(0, buttonCount).map((name) => {
          const value = fake.held[name] ?? 0;
          return { value, pressed: value > 0.5, touched: value > 0 };
        });
      },
      vibrationActuator: canVibrate
        ? { playEffect: (type: string, params: object) => fake.playEffect(type, params) }
        : null,
    } as unknown as Gamepad,
  };
  return fake;
}

/** Replaces the browser's controllers and animation frames with controlled ones. */
export function installFakeInput() {
  const pads: (Gamepad | null)[] = [null, null, null, null];
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 1;
  let now = 0;

  Object.assign(navigator, { getGamepads: () => [...pads] });
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.set(nextFrame, callback);
    return nextFrame++;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    frames.delete(id);
  });

  const dispatch = (type: string, gamepad: Gamepad) => {
    window.dispatchEvent(Object.assign(new Event(type), { gamepad }));
  };

  return {
    pads,
    frames,
    plug(fake: FakeGamepad) {
      pads[fake.pad.index] = fake.pad;
      dispatch('gamepadconnected', fake.pad);
    },
    unplug(fake: FakeGamepad) {
      pads[fake.pad.index] = null;
      dispatch('gamepaddisconnected', { ...fake.pad, connected: false });
    },
    /** Runs the pending animation frames, `elapsedMs` after the previous ones. */
    frame(elapsedMs = 16) {
      now += elapsedMs;
      const callbacks = [...frames.values()];
      frames.clear();
      for (const callback of callbacks) callback(now);
    },
  };
}
