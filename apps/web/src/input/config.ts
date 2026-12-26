import type { InputAction } from './types.ts';

/** Values up to `inner` read as 0, values from `outer` as 1, with a linear ramp between. */
export interface DeadZone {
  readonly inner: number;
  readonly outer: number;
}

export interface InputConfig {
  readonly deadZones: { readonly stick: DeadZone; readonly trigger: DeadZone };
  /**
   * An action starts at `press` and ends below `release`. The gap keeps an analog control
   * resting near the threshold from flickering.
   */
  readonly actuation: { readonly press: number; readonly release: number };
  readonly repeat: {
    readonly actions: readonly InputAction[];
    readonly initialDelayMs: number;
    readonly intervalMs: number;
  };
}

export const DEFAULT_INPUT_CONFIG: InputConfig = {
  deadZones: {
    stick: { inner: 0.15, outer: 0.95 },
    trigger: { inner: 0.05, outer: 0.95 },
  },
  actuation: { press: 0.6, release: 0.45 },
  repeat: {
    actions: ['NAVIGATE_UP', 'NAVIGATE_DOWN', 'NAVIGATE_LEFT', 'NAVIGATE_RIGHT'],
    initialDelayMs: 400,
    intervalMs: 120,
  },
};
