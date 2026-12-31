/** What a player means, independent of the device that produced it. */
export const INPUT_ACTIONS = [
  'CONFIRM',
  'CANCEL',
  'NAVIGATE_UP',
  'NAVIGATE_DOWN',
  'NAVIGATE_LEFT',
  'NAVIGATE_RIGHT',
  'MENU',
  'PAUSE',
  'PRIMARY_ACTION',
  'SECONDARY_ACTION',
  'PREVIOUS_TAB',
  'NEXT_TAB',
  'TOGGLE_FULLSCREEN',
  // Each has a control of its own, unlike PRIMARY_ACTION and SECONDARY_ACTION, which share theirs with
  // the triggers. A control may stand for several actions: a screen listens to the ones it means.
  'CONTEXT_ACTION',
  'OPEN_INVENTORY',
] as const;
export type InputAction = (typeof INPUT_ACTIONS)[number];

/**
 * Continuous input. Every vector uses x = right and y = up, as Three.js does.
 *
 * - `NAVIGATION` and `SECONDARY`: length 0 to 1.
 * - `POINTER`: position in the viewport, from -1 to 1 per axis.
 * - `SCROLL`: wheel notches since the previous update.
 */
export type AnalogInput = 'NAVIGATION' | 'SECONDARY' | 'POINTER' | 'SCROLL';

export interface Vector2 {
  readonly x: number;
  readonly y: number;
}

/**
 * `pressed` and `released` last exactly one update, so a consumer that runs once per frame
 * sees each of them once.
 */
export type ActionPhase = 'idle' | 'pressed' | 'held' | 'released';

/** One device's input after normalization and mapping. Missing entries are neutral. */
export interface InputSample {
  /** From 0 to 1. Digital controls are either. */
  readonly actions: Readonly<Partial<Record<InputAction, number>>>;
  readonly analog: Readonly<Partial<Record<AnalogInput, Vector2>>>;
}

/** Read access to current input, for consumers that poll once per frame. */
export interface InputReader {
  phase(action: InputAction): ActionPhase;
  /** Whether the action is pressed or held. */
  isActive(action: InputAction): boolean;
  /** Whether a menu should react now: just pressed, or repeating while held. */
  isTriggered(action: InputAction): boolean;
  /** How far the action's control is pushed, from 0 to 1. */
  value(action: InputAction): number;
  analog(input: AnalogInput): Vector2;
}

export const LOCAL_PLAYER_SLOTS = [1, 2, 3, 4] as const;
/** A seat at the shared screen. A technical input assignment, not a game entity. */
export type LocalPlayerSlot = (typeof LOCAL_PLAYER_SLOTS)[number];

/** Identifies one connection of a device. A controller that reconnects gets a new one. */
export type DeviceId = string;

export interface InputDevice {
  readonly id: DeviceId;
  readonly kind: 'keyboard-mouse' | 'gamepad';
  /** For display only: several controllers may share a name. */
  readonly name: string;
  /** Whether the default bindings apply. Without them a device only offers raw input. */
  readonly hasStandardMapping: boolean;
  readonly canVibrate: boolean;
  /** Which labels its buttons carry. A guess for display, `xbox` when unknown. */
  readonly gamepadFamily: 'xbox' | 'playstation';
}

export interface ActionEvent {
  /** Null while the device is not assigned to a player. */
  readonly player: LocalPlayerSlot | null;
  readonly deviceId: DeviceId;
  readonly action: InputAction;
  readonly type: 'pressed' | 'repeated' | 'released';
  readonly value: number;
}
