import type { InputConfig } from '../config.ts';
import { applyDeadZone, applyRadialDeadZone } from '../dead-zone.ts';
import type { Vector2 } from '../types.ts';

/** Button order of the W3C "standard" mapping. Names are positions, as labels vary. */
export const STANDARD_BUTTONS = [
  'FACE_BOTTOM',
  'FACE_RIGHT',
  'FACE_LEFT',
  'FACE_TOP',
  'LEFT_BUMPER',
  'RIGHT_BUMPER',
  'LEFT_TRIGGER',
  'RIGHT_TRIGGER',
  'SELECT',
  'START',
  'LEFT_STICK_PRESS',
  'RIGHT_STICK_PRESS',
  'DPAD_UP',
  'DPAD_DOWN',
  'DPAD_LEFT',
  'DPAD_RIGHT',
  'HOME',
] as const;
export type StandardButton = (typeof STANDARD_BUTTONS)[number];

/** A controller's state as the browser reports it, where y = down. */
export interface RawGamepadState {
  readonly buttons: readonly number[];
  readonly axes: readonly number[];
}

/** A standard controller's state without drift, where y = up. */
export interface GamepadControls {
  readonly buttons: Readonly<Record<StandardButton, number>>;
  readonly leftStick: Vector2;
  readonly rightStick: Vector2;
}

/** `blocked` means that the page's Permissions Policy forbids the API. */
export type GamepadAvailability = 'available' | 'unsupported' | 'blocked';

export function getGamepadAvailability(): GamepadAvailability {
  if (typeof navigator.getGamepads !== 'function') return 'unsupported';
  try {
    navigator.getGamepads();
    return 'available';
  } catch {
    return 'blocked';
  }
}

export function readGamepads(): Gamepad[] {
  if (typeof navigator.getGamepads !== 'function') return [];
  try {
    return navigator.getGamepads().filter((pad): pad is Gamepad => pad?.connected === true);
  } catch {
    return [];
  }
}

export function readGamepadState(pad: Gamepad): RawGamepadState {
  return {
    // Some digital buttons only set `pressed`.
    buttons: pad.buttons.map(({ value, pressed }) => (value === 0 && pressed ? 1 : value)),
    axes: [...pad.axes],
  };
}

/** Controls that the controller does not have read as neutral. */
export function normalizeGamepad(
  { buttons, axes }: RawGamepadState,
  { stick, trigger }: InputConfig['deadZones'],
): GamepadControls {
  const values = Object.fromEntries(
    STANDARD_BUTTONS.map((name, index) => [name, buttons[index] ?? 0]),
  ) as Record<StandardButton, number>;
  values.LEFT_TRIGGER = applyDeadZone(values.LEFT_TRIGGER, trigger);
  values.RIGHT_TRIGGER = applyDeadZone(values.RIGHT_TRIGGER, trigger);
  return {
    buttons: values,
    leftStick: applyRadialDeadZone({ x: axes[0] ?? 0, y: -(axes[1] ?? 0) }, stick),
    rightStick: applyRadialDeadZone({ x: axes[2] ?? 0, y: -(axes[3] ?? 0) }, stick),
  };
}

/** Removes the vendor and product codes that browsers add to the name. */
export function gamepadDisplayName(id: string): string {
  const name = id
    .replace(/\s*\((?:STANDARD GAMEPAD|Vendor:).*$/i, '')
    .replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '')
    .trim();
  return name || 'Unnamed controller';
}

/** Sony's vendor code covers controllers that only call themselves "Wireless Controller". */
export const gamepadFamily = (id: string) =>
  /054c|sony|playstation|dualshock|dualsense/i.test(id) ? 'playstation' : 'xbox';

/** TypeScript declares these as always present, which is not true in every browser. */
type MaybeActuator = (GamepadHapticActuator & { effects?: readonly string[] }) | null | undefined;

function rumbleActuator(pad: Gamepad): GamepadHapticActuator | null {
  const actuator = pad.vibrationActuator as MaybeActuator;
  if (typeof actuator?.playEffect !== 'function') return null;
  // Only some browsers list the effects.
  return actuator.effects?.includes('dual-rumble') === false ? null : actuator;
}

export const canGamepadVibrate = (pad: Gamepad) => rumbleActuator(pad) !== null;

export interface Vibration {
  readonly durationMs: number;
  /** Low-frequency motor, from 0 to 1. */
  readonly strong: number;
  /** High-frequency motor, from 0 to 1. */
  readonly weak: number;
}

/** Resolves to whether the browser accepted the effect. Never rejects. */
export async function vibrateGamepad(pad: Gamepad, vibration: Vibration): Promise<boolean> {
  try {
    const result = await rumbleActuator(pad)?.playEffect('dual-rumble', {
      duration: vibration.durationMs,
      strongMagnitude: vibration.strong,
      weakMagnitude: vibration.weak,
    });
    return result !== undefined;
  } catch {
    return false;
  }
}
