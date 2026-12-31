import type { GamepadControls, StandardButton } from './adapters/gamepad.ts';
import type { MouseButton, MouseState } from './adapters/mouse.ts';
import { INPUT_ACTIONS, type InputAction, type InputSample, type Vector2 } from './types.ts';

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
type StickDirection = `${'LEFT' | 'RIGHT'}_STICK_${Direction}`;
export type GamepadControl = StandardButton | StickDirection;

/** The only place that relates physical controls to actions. */
export interface InputBindings {
  readonly gamepad: Readonly<Record<InputAction, readonly GamepadControl[]>>;
  /** `KeyboardEvent.code` values: positions on the keyboard, whatever its layout. */
  readonly keyboard: Readonly<Record<InputAction, readonly string[]>>;
  readonly mouse: Readonly<Partial<Record<InputAction, readonly MouseButton[]>>>;
}

/** Provisional defaults, not final gameplay bindings. */
export const DEFAULT_BINDINGS: InputBindings = {
  gamepad: {
    CONFIRM: ['FACE_BOTTOM'],
    CANCEL: ['FACE_RIGHT'],
    NAVIGATE_UP: ['DPAD_UP', 'LEFT_STICK_UP'],
    NAVIGATE_DOWN: ['DPAD_DOWN', 'LEFT_STICK_DOWN'],
    NAVIGATE_LEFT: ['DPAD_LEFT', 'LEFT_STICK_LEFT'],
    NAVIGATE_RIGHT: ['DPAD_RIGHT', 'LEFT_STICK_RIGHT'],
    MENU: ['START'],
    PAUSE: ['SELECT'],
    PRIMARY_ACTION: ['FACE_LEFT', 'RIGHT_TRIGGER'],
    SECONDARY_ACTION: ['FACE_TOP', 'LEFT_TRIGGER'],
    PREVIOUS_TAB: ['LEFT_BUMPER'],
    NEXT_TAB: ['RIGHT_BUMPER'],
    TOGGLE_FULLSCREEN: ['RIGHT_STICK_PRESS'],
    CONTEXT_ACTION: ['FACE_LEFT'],
    OPEN_INVENTORY: ['FACE_TOP'],
  },
  keyboard: {
    CONFIRM: ['Enter', 'NumpadEnter'],
    CANCEL: ['Escape'],
    NAVIGATE_UP: ['ArrowUp', 'KeyW'],
    NAVIGATE_DOWN: ['ArrowDown', 'KeyS'],
    NAVIGATE_LEFT: ['ArrowLeft', 'KeyA'],
    NAVIGATE_RIGHT: ['ArrowRight', 'KeyD'],
    MENU: ['KeyM'],
    PAUSE: ['KeyP'],
    PRIMARY_ACTION: ['Space'],
    SECONDARY_ACTION: ['KeyF'],
    PREVIOUS_TAB: ['KeyQ'],
    NEXT_TAB: ['KeyE'],
    TOGGLE_FULLSCREEN: ['KeyV'],
    CONTEXT_ACTION: ['KeyX'],
    OPEN_INVENTORY: ['KeyI'],
  },
  mouse: {
    PRIMARY_ACTION: ['LEFT'],
    SECONDARY_ACTION: ['RIGHT'],
  },
};

function stickDirections(stick: Vector2, side: 'LEFT' | 'RIGHT') {
  return {
    [`${side}_STICK_UP`]: Math.max(stick.y, 0),
    [`${side}_STICK_DOWN`]: Math.max(-stick.y, 0),
    [`${side}_STICK_LEFT`]: Math.max(-stick.x, 0),
    [`${side}_STICK_RIGHT`]: Math.max(stick.x, 0),
  } as Record<StickDirection, number>;
}

export function mapGamepad(
  { buttons, leftStick, rightStick }: GamepadControls,
  bindings: InputBindings['gamepad'],
): InputSample {
  const controls: Record<GamepadControl, number> = {
    ...buttons,
    ...stickDirections(leftStick, 'LEFT'),
    ...stickDirections(rightStick, 'RIGHT'),
  };
  const actions: Partial<Record<InputAction, number>> = {};
  for (const action of INPUT_ACTIONS) {
    actions[action] = Math.max(0, ...bindings[action].map((control) => controls[control]));
  }
  return { actions, analog: { NAVIGATION: leftStick, SECONDARY: rightStick } };
}

/** The keyboard and the mouse are used by the same person, so they form one device. */
export function mapKeyboardAndMouse(
  keys: ReadonlySet<string>,
  mouse: MouseState,
  bindings: Pick<InputBindings, 'keyboard' | 'mouse'>,
): InputSample {
  const actions: Partial<Record<InputAction, number>> = {};
  for (const action of INPUT_ACTIONS) {
    const isDown =
      bindings.keyboard[action].some((code) => keys.has(code)) ||
      bindings.mouse[action]?.some((button) => mouse.buttons.has(button));
    actions[action] = isDown ? 1 : 0;
  }

  const x = (actions.NAVIGATE_RIGHT ?? 0) - (actions.NAVIGATE_LEFT ?? 0);
  const y = (actions.NAVIGATE_UP ?? 0) - (actions.NAVIGATE_DOWN ?? 0);
  // Diagonals must not be longer than a stick allows.
  const length = Math.hypot(x, y) || 1;
  return {
    actions,
    analog: {
      NAVIGATION: { x: x / length, y: y / length },
      POINTER: mouse.pointer,
      SCROLL: mouse.scroll,
    },
  };
}
