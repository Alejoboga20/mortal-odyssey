/**
 * Entry point of the input system. Game and interface code imports from here and never
 * handles gamepads, keys or buttons itself. See docs/INPUT_SYSTEM.md.
 */
import { InputSystem } from './input-system.ts';

export type { InputState } from './input-system.ts';
export type { Vibration } from './adapters/gamepad.ts';
export {
  INPUT_ACTIONS,
  LOCAL_PLAYER_SLOTS,
  type ActionEvent,
  type ActionPhase,
  type AnalogInput,
  type DeviceId,
  type InputAction,
  type InputDevice,
  type InputReader,
  type LocalPlayerSlot,
  type Vector2,
} from './types.ts';

/** The application's only instance. It does nothing until started: see `useInputSystem`. */
export const inputSystem = new InputSystem();
