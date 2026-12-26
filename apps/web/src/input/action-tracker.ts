import type { InputConfig } from './config.ts';
import {
  INPUT_ACTIONS,
  type ActionEvent,
  type ActionPhase,
  type AnalogInput,
  type InputAction,
  type InputReader,
  type InputSample,
  type Vector2,
} from './types.ts';

export type ActionChange = Pick<ActionEvent, 'action' | 'type' | 'value'>;

interface ActionState {
  phase: ActionPhase;
  value: number;
  isRepeating: boolean;
  nextRepeatAt: number;
  /** Ignored until the control is let go. */
  isBlocked: boolean;
}

const NEUTRAL: Vector2 = { x: 0, y: 0 };

/** Turns one device's successive samples into presses, holds, repeats and releases. */
export class ActionTracker implements InputReader {
  readonly #config: InputConfig;
  readonly #states = new Map<InputAction, ActionState>();
  #analog: InputSample['analog'] = {};
  readonly #blockedAnalog = new Set<AnalogInput>();

  constructor(config: InputConfig) {
    this.#config = config;
    for (const action of INPUT_ACTIONS) {
      this.#states.set(action, {
        phase: 'idle',
        value: 0,
        isRepeating: false,
        nextRepeatAt: 0,
        isBlocked: false,
      });
    }
  }

  /** Whether this sample would start the action. */
  wouldPress(action: InputAction, sample: InputSample): boolean {
    const value = sample.actions[action] ?? 0;
    return (
      !this.isActive(action) &&
      !this.#states.get(action)?.isBlocked &&
      value >= this.#config.actuation.press
    );
  }

  update(sample: InputSample, now: number): ActionChange[] {
    const { actuation, repeat } = this.#config;
    const changes: ActionChange[] = [];
    this.#analog = sample.analog;
    for (const input of this.#blockedAnalog) {
      const { x, y } = sample.analog[input] ?? NEUTRAL;
      if (x === 0 && y === 0) this.#blockedAnalog.delete(input);
    }

    for (const [action, state] of this.#states) {
      const value = sample.actions[action] ?? 0;
      const wasActive = this.isActive(action);
      const isDown = value >= (wasActive || state.isBlocked ? actuation.release : actuation.press);

      if (state.isBlocked && isDown) {
        state.phase = 'idle';
        continue;
      }
      state.isBlocked = false;
      state.value = value;
      state.isRepeating = false;

      if (isDown && !wasActive) {
        state.phase = 'pressed';
        state.nextRepeatAt = now + repeat.initialDelayMs;
        changes.push({ action, type: 'pressed', value });
      } else if (isDown) {
        state.phase = 'held';
        if (repeat.actions.includes(action) && now >= state.nextRepeatAt) {
          state.isRepeating = true;
          // From now, so that a stalled page does not cause a burst.
          state.nextRepeatAt = now + repeat.intervalMs;
          changes.push({ action, type: 'repeated', value });
        }
      } else if (wasActive) {
        state.phase = 'released';
        changes.push({ action, type: 'released', value });
      } else {
        state.phase = 'idle';
      }
    }
    return changes;
  }

  /**
   * Ends every action at once and ignores each control until it has been let go. Used when
   * input stops arriving or changes owner, so that nothing stays held or carries over.
   */
  releaseAll(): ActionChange[] {
    const changes: ActionChange[] = [];
    this.#analog = {};
    this.#blockedAnalog.add('NAVIGATION').add('SECONDARY');
    for (const [action, state] of this.#states) {
      if (this.isActive(action)) changes.push({ action, type: 'released', value: 0 });
      Object.assign(state, { phase: 'idle', value: 0, isRepeating: false, isBlocked: true });
    }
    return changes;
  }

  phase(action: InputAction): ActionPhase {
    return this.#states.get(action)?.phase ?? 'idle';
  }

  isActive(action: InputAction): boolean {
    const phase = this.phase(action);
    return phase === 'pressed' || phase === 'held';
  }

  isTriggered(action: InputAction): boolean {
    return this.phase(action) === 'pressed' || this.#states.get(action)?.isRepeating === true;
  }

  value(action: InputAction): number {
    return this.#states.get(action)?.value ?? 0;
  }

  analog(input: AnalogInput): Vector2 {
    return (!this.#blockedAnalog.has(input) && this.#analog[input]) || NEUTRAL;
  }
}

/** Reads several devices as one: the strongest input wins. */
export function combineReaders(getReaders: () => Iterable<InputReader>): InputReader {
  const readers = () => [...getReaders()];
  return {
    phase(action) {
      const phases = readers().map((reader) => reader.phase(action));
      const order = ['pressed', 'held', 'released'] as const;
      return order.find((phase) => phases.includes(phase)) ?? 'idle';
    },
    isActive: (action) => readers().some((reader) => reader.isActive(action)),
    isTriggered: (action) => readers().some((reader) => reader.isTriggered(action)),
    value: (action) => Math.max(0, ...readers().map((reader) => reader.value(action))),
    analog: (input) =>
      readers()
        .map((reader) => reader.analog(input))
        .reduce(
          (best, next) => (Math.hypot(next.x, next.y) > Math.hypot(best.x, best.y) ? next : best),
          NEUTRAL,
        ),
  };
}
