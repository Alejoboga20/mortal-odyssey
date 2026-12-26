import type { StandardButton } from '../../input/adapters/gamepad.ts';
import type { GamepadControl, InputBindings } from '../../input/bindings.ts';
import type { InputAction, InputDevice } from '../../input/index.ts';

export type GamepadFamily = InputDevice['gamepadFamily'];

const COMMON = {
  DPAD_UP: '↑',
  DPAD_DOWN: '↓',
  DPAD_LEFT: '←',
  DPAD_RIGHT: '→',
  LEFT_STICK_UP: 'LS ↑',
  LEFT_STICK_DOWN: 'LS ↓',
  LEFT_STICK_LEFT: 'LS ←',
  LEFT_STICK_RIGHT: 'LS →',
  RIGHT_STICK_UP: 'RS ↑',
  RIGHT_STICK_DOWN: 'RS ↓',
  RIGHT_STICK_LEFT: 'RS ←',
  RIGHT_STICK_RIGHT: 'RS →',
  HOME: 'Home',
};

export const GAMEPAD_LABELS: Record<GamepadFamily, Record<GamepadControl, string>> = {
  xbox: {
    ...COMMON,
    FACE_BOTTOM: 'A',
    FACE_RIGHT: 'B',
    FACE_LEFT: 'X',
    FACE_TOP: 'Y',
    LEFT_BUMPER: 'LB',
    RIGHT_BUMPER: 'RB',
    LEFT_TRIGGER: 'LT',
    RIGHT_TRIGGER: 'RT',
    SELECT: 'View',
    START: 'Menu',
    LEFT_STICK_PRESS: 'LS',
    RIGHT_STICK_PRESS: 'RS',
  },
  playstation: {
    ...COMMON,
    FACE_BOTTOM: '✕',
    FACE_RIGHT: '○',
    FACE_LEFT: '□',
    FACE_TOP: '△',
    LEFT_BUMPER: 'L1',
    RIGHT_BUMPER: 'R1',
    LEFT_TRIGGER: 'L2',
    RIGHT_TRIGGER: 'R2',
    SELECT: 'Create',
    START: 'Options',
    LEFT_STICK_PRESS: 'L3',
    RIGHT_STICK_PRESS: 'R3',
  },
};

const KEY_LABELS: Record<string, string> = {
  Escape: 'Esc',
  NumpadEnter: 'Num Enter',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

export const keyLabel = (code: string) => KEY_LABELS[code] ?? code.replace(/^Key/, '');

/** The controls that produce an action on a device, for people to read. */
export function describeBinding(
  bindings: InputBindings,
  action: InputAction,
  device: Pick<InputDevice, 'kind' | 'gamepadFamily'>,
): string {
  const labels =
    device.kind === 'gamepad'
      ? bindings.gamepad[action].map((control) => GAMEPAD_LABELS[device.gamepadFamily][control])
      : [
          ...bindings.keyboard[action].map(keyLabel),
          ...(bindings.mouse[action] ?? []).map((button) => `${button.toLowerCase()} click`),
        ];
  return labels.join(' · ');
}

/** Tooltip of a drawn button: its label and what it does. */
export function describeButton(
  bindings: InputBindings,
  button: StandardButton,
  family: GamepadFamily,
): string {
  const action = Object.entries(bindings.gamepad).find(([, controls]) => controls.includes(button));
  return `${GAMEPAD_LABELS[family][button]}: ${action?.[0] ?? 'not used'}`;
}
