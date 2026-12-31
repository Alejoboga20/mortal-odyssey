import type { InputAction } from '../../input/index.ts';

/**
 * What the interface does with semantic actions. Screens name a command, never an action or a button.
 *
 * Follows the PROVISIONAL mapping of the UI/UX Design Document. The names of two actions are older than
 * that mapping: the Menu button produces MENU and opens the pause menu, and the View button produces PAUSE
 * and opens the overview.
 */
export const COMMAND_ACTIONS = {
  confirm: 'CONFIRM',
  cancel: 'CANCEL',
  /** More to do with what has the focus. */
  context: 'CONTEXT_ACTION',
  inventory: 'OPEN_INVENTORY',
  previousTab: 'PREVIOUS_TAB',
  nextTab: 'NEXT_TAB',
  pause: 'MENU',
  overview: 'PAUSE',
} as const satisfies Record<string, InputAction>;

export type UiCommand = keyof typeof COMMAND_ACTIONS;

export const commandOf = (action: InputAction): UiCommand | null =>
  (Object.keys(COMMAND_ACTIONS) as UiCommand[]).find(
    (command) => COMMAND_ACTIONS[command] === action,
  ) ?? null;

export type Direction = 'up' | 'down' | 'left' | 'right';

export const DIRECTION_ACTIONS = {
  up: 'NAVIGATE_UP',
  down: 'NAVIGATE_DOWN',
  left: 'NAVIGATE_LEFT',
  right: 'NAVIGATE_RIGHT',
} as const satisfies Record<Direction, InputAction>;

export const directionOf = (action: InputAction): Direction | null =>
  (Object.keys(DIRECTION_ACTIONS) as Direction[]).find(
    (direction) => DIRECTION_ACTIONS[direction] === action,
  ) ?? null;
