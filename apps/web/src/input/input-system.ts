import { createStore, type StoreApi } from 'zustand/vanilla';

import { ActionTracker, combineReaders, type ActionChange } from './action-tracker.ts';
import {
  canGamepadVibrate,
  gamepadDisplayName,
  gamepadFamily,
  getGamepadAvailability,
  normalizeGamepad,
  readGamepads,
  readGamepadState,
  vibrateGamepad,
  type GamepadAvailability,
  type RawGamepadState,
  type Vibration,
} from './adapters/gamepad.ts';
import { KeyboardAdapter } from './adapters/keyboard.ts';
import { MouseAdapter, type MouseState } from './adapters/mouse.ts';
import {
  DEFAULT_BINDINGS,
  mapGamepad,
  mapKeyboardAndMouse,
  type InputBindings,
} from './bindings.ts';
import { DEFAULT_INPUT_CONFIG, type InputConfig } from './config.ts';
import {
  assign,
  findSlot,
  findSlotToJoin,
  NO_ASSIGNMENTS,
  unassign,
  type Assignments,
} from './player-assignments.ts';
import type {
  ActionEvent,
  DeviceId,
  InputDevice,
  InputReader,
  InputSample,
  LocalPlayerSlot,
} from './types.ts';

export const KEYBOARD_MOUSE_ID: DeviceId = 'keyboard-mouse';

const KEYBOARD_MOUSE: InputDevice = {
  id: KEYBOARD_MOUSE_ID,
  kind: 'keyboard-mouse',
  name: 'Keyboard and mouse',
  hasStandardMapping: true,
  canVibrate: false,
  gamepadFamily: 'xbox',
};

/** State that changes rarely, so React may observe it. Never put per-frame input here. */
export interface InputState {
  readonly gamepadAvailability: GamepadAvailability;
  /** False while the page has no focus. No input is read then. */
  readonly isListening: boolean;
  readonly devices: readonly InputDevice[];
  readonly assignments: Assignments;
  /** Whether unassigned devices can join by pressing CONFIRM. */
  readonly isJoiningEnabled: boolean;
  /** The slot that the next device to join will get, if one was chosen. */
  readonly joinTarget: LocalPlayerSlot | null;
}

export type RawInput =
  | ({ readonly kind: 'gamepad' } & RawGamepadState)
  | {
      readonly kind: 'keyboard-mouse';
      readonly keys: ReadonlySet<string>;
      readonly mouse: MouseState;
    };

interface ConnectedGamepad {
  readonly device: InputDevice;
  readonly browserId: string;
}

const NEUTRAL_SAMPLE: InputSample = { actions: {}, analog: {} };

/**
 * Reads every device once per animation frame and turns it into actions per player.
 *
 * Consumers either poll a reader once per frame or subscribe to events. Neither touches
 * React. The loop is independent of React and of the rendering loop.
 */
export class InputSystem {
  readonly store: StoreApi<InputState> = createStore<InputState>()(() => ({
    gamepadAvailability: getGamepadAvailability(),
    isListening: false,
    devices: [KEYBOARD_MOUSE],
    assignments: NO_ASSIGNMENTS,
    isJoiningEnabled: false,
    joinTarget: null,
  }));

  /** Every device together, assigned or not. For menus and other shared behaviour. */
  readonly application: InputReader;

  readonly #config: InputConfig;
  /** For showing people which control does what. */
  readonly bindings: InputBindings;
  readonly #keyboard = new KeyboardAdapter();
  readonly #mouse = new MouseAdapter();
  /** By `Gamepad.index`, which only identifies a controller while it stays connected. */
  readonly #gamepads = new Map<number, ConnectedGamepad>();
  readonly #trackers = new Map<DeviceId, ActionTracker>();
  readonly #raw = new Map<DeviceId, RawInput>();
  readonly #players: Readonly<Record<LocalPlayerSlot, InputReader>>;
  readonly #actionListeners = new Set<(event: ActionEvent) => void>();
  readonly #updateListeners = new Set<() => void>();

  readonly #queue: ActionEvent[] = [];
  #isDelivering = false;

  #users = 0;
  #isRunning = false;
  #frame = 0;
  #listeners = new AbortController();
  #connections = 0;

  constructor(config = DEFAULT_INPUT_CONFIG, bindings = DEFAULT_BINDINGS) {
    this.#config = config;
    this.bindings = bindings;
    this.#trackers.set(KEYBOARD_MOUSE_ID, new ActionTracker(config));
    this.application = combineReaders(() => this.#trackers.values());
    const player = (slot: LocalPlayerSlot) =>
      combineReaders(() => {
        const deviceId = this.store.getState().assignments[slot]?.deviceId;
        const tracker = deviceId === undefined ? undefined : this.#trackers.get(deviceId);
        return tracker ? [tracker] : [];
      });
    this.#players = { 1: player(1), 2: player(2), 3: player(3), 4: player(4) };
  }

  /**
   * Starts reading input and returns a function that stops it. Several callers share one
   * loop, which ends with the last of them. When one screen replaces another in the same
   * React commit, the loop and the connected controllers carry over.
   */
  start(): () => void {
    this.#users += 1;
    if (!this.#isRunning) this.#begin();
    let isStopped = false;
    return () => {
      if (isStopped) return;
      isStopped = true;
      this.#users -= 1;
      queueMicrotask(() => {
        if (this.#users === 0 && this.#isRunning) this.#end();
      });
    };
  }

  /**
   * Input of one player. Follows the slot, so it may be kept: it is neutral while the slot has
   * no connected device, and reads whichever device the slot has at the time.
   */
  player(slot: LocalPlayerSlot): InputReader {
    return this.#players[slot];
  }

  /** Reports every action of every device. `event.player` says whose it is. */
  onAction(listener: (event: ActionEvent) => void): () => void {
    this.#actionListeners.add(listener);
    return () => this.#actionListeners.delete(listener);
  }

  /** Runs after each update, up to once per frame. Do not set React state in it. */
  onUpdate(listener: () => void): () => void {
    this.#updateListeners.add(listener);
    return () => this.#updateListeners.delete(listener);
  }

  /** The device's last state before normalization. For diagnostics only. */
  readRaw(deviceId: DeviceId): RawInput | null {
    return this.#raw.get(deviceId) ?? null;
  }

  /** Moves the device if it already had a player: see `assign` in player-assignments.ts. */
  assignDevice(slot: LocalPlayerSlot, deviceId: DeviceId): void {
    const device = this.#findDevice(deviceId);
    const { assignments } = this.store.getState();
    if (!device || assignments[slot]?.deviceId === deviceId) return;

    this.#setAssignments(assign(assignments, slot, { deviceId, deviceName: device.name }));
    if (this.store.getState().joinTarget === slot) this.store.setState({ joinTarget: null });
  }

  unassignSlot(slot: LocalPlayerSlot): void {
    this.#setAssignments(unassign(this.store.getState().assignments, slot));
  }

  setJoiningEnabled(isJoiningEnabled: boolean): void {
    this.store.setState({ isJoiningEnabled, joinTarget: null });
  }

  /** Reserves the next join for a slot, even an occupied one. Null cancels. */
  setJoinTarget(joinTarget: LocalPlayerSlot | null): void {
    this.store.setState({ joinTarget });
  }

  /**
   * Ends every action in progress and ignores each control until it has been let go. For a change of
   * screen, so that what was pressed for one screen does nothing on the next.
   */
  interrupt(): void {
    for (const deviceId of this.#trackers.keys()) this.#enqueueRelease(deviceId);
    this.#deliver();
  }

  /** Resolves to whether the player's controller accepted the vibration. */
  async vibrate(slot: LocalPlayerSlot, vibration: Vibration): Promise<boolean> {
    const deviceId = this.store.getState().assignments[slot]?.deviceId;
    const pad = readGamepads().find(
      ({ index }) => deviceId !== undefined && this.#gamepads.get(index)?.device.id === deviceId,
    );
    return pad ? vibrateGamepad(pad, vibration) : false;
  }

  #begin(): void {
    this.#isRunning = true;
    this.#listeners = new AbortController();
    const { signal } = this.#listeners;
    this.#keyboard.attach(signal);
    this.#mouse.attach(signal);
    // Polling alone would miss a controller that is replaced between two frames.
    window.addEventListener('gamepadconnected', () => this.#syncGamepads(), { signal });
    window.addEventListener(
      'gamepaddisconnected',
      ({ gamepad }) => {
        this.#disconnect(gamepad.index);
      },
      { signal },
    );
    window.addEventListener('blur', () => this.#suspend(), { signal });
    // The browser may swallow a release while it changes the window.
    document.addEventListener('fullscreenchange', () => this.#suspend(), { signal });
    // Hidden pages get no animation frames, so this cannot wait for the next update.
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.#suspend();
      },
      { signal },
    );
    this.store.setState({ gamepadAvailability: getGamepadAvailability() });
    this.#frame = requestAnimationFrame(this.#onFrame);
  }

  #end(): void {
    this.#isRunning = false;
    cancelAnimationFrame(this.#frame);
    this.#listeners.abort();
    this.#suspend();
    // Changes would go unnoticed from now on, so nothing may be assumed later.
    for (const index of [...this.#gamepads.keys()]) this.#disconnect(index);
  }

  readonly #onFrame = (now: number) => {
    this.#frame = requestAnimationFrame(this.#onFrame);
    this.#syncGamepads();
    if (document.hasFocus()) {
      if (!this.store.getState().isListening) this.store.setState({ isListening: true });
      this.#readKeyboardAndMouse(now);
      this.#readGamepads(now);
    } else if (this.store.getState().isListening) {
      this.#suspend();
    }
    for (const listener of this.#updateListeners) listener();
  };

  #readKeyboardAndMouse(now: number): void {
    const keys = this.#keyboard.read();
    const mouse = this.#mouse.read();
    this.#raw.set(KEYBOARD_MOUSE_ID, { kind: 'keyboard-mouse', keys, mouse });
    this.#update(KEYBOARD_MOUSE, mapKeyboardAndMouse(keys, mouse, this.bindings), now);
  }

  #readGamepads(now: number): void {
    for (const pad of readGamepads()) {
      const device = this.#gamepads.get(pad.index)?.device;
      if (!device) continue;
      const raw = readGamepadState(pad);
      this.#raw.set(device.id, { kind: 'gamepad', ...raw });
      // Without a known layout, guessing would trigger the wrong actions.
      const sample = device.hasStandardMapping
        ? mapGamepad(normalizeGamepad(raw, this.#config.deadZones), this.bindings.gamepad)
        : NEUTRAL_SAMPLE;
      this.#update(device, sample, now);
    }
  }

  #update(device: InputDevice, sample: InputSample, now: number): void {
    const tracker = this.#trackers.get(device.id);
    if (!tracker) return;
    // Joining releases the device, so this press does nothing else.
    if (tracker.wouldPress('CONFIRM', sample)) this.#join(device);
    this.#enqueue(device.id, tracker.update(sample, now));
    this.#deliver();
  }

  #join(device: InputDevice): void {
    const { assignments, isJoiningEnabled, joinTarget } = this.store.getState();
    if (!isJoiningEnabled || findSlot(assignments, device.id)) return;
    const slot =
      joinTarget ??
      findSlotToJoin(
        assignments,
        (id) => this.#findDevice(id) !== undefined,
        device.kind === 'gamepad',
      );
    if (slot) this.assignDevice(slot, device.id);
  }

  #setAssignments(next: Assignments): void {
    const { assignments } = this.store.getState();
    // Actions in progress end for the player who started them.
    for (const { id } of this.store.getState().devices) {
      if (findSlot(assignments, id) !== findSlot(next, id)) this.#enqueueRelease(id);
    }
    this.store.setState({ assignments: next });
    this.#deliver();
  }

  #findDevice(deviceId: DeviceId): InputDevice | undefined {
    return this.store.getState().devices.find(({ id }) => id === deviceId);
  }

  #syncGamepads(): void {
    const pads = readGamepads();
    for (const [index, { browserId }] of [...this.#gamepads]) {
      if (!pads.some((pad) => pad.index === index && pad.id === browserId)) this.#disconnect(index);
    }
    for (const pad of pads) {
      if (!this.#gamepads.has(pad.index)) this.#connect(pad);
    }
  }

  #connect(pad: Gamepad): void {
    this.#connections += 1;
    const device: InputDevice = {
      id: `gamepad-${this.#connections}`,
      kind: 'gamepad',
      name: gamepadDisplayName(pad.id),
      hasStandardMapping: pad.mapping === 'standard',
      canVibrate: canGamepadVibrate(pad),
      gamepadFamily: gamepadFamily(pad.id),
    };
    this.#gamepads.set(pad.index, { device, browserId: pad.id });
    this.#trackers.set(device.id, new ActionTracker(this.#config));
    this.store.setState(({ devices }) => ({ devices: [...devices, device] }));
  }

  #disconnect(index: number): void {
    const deviceId = this.#gamepads.get(index)?.device.id;
    if (!deviceId) return;
    this.#enqueueRelease(deviceId);
    this.#gamepads.delete(index);
    this.#trackers.delete(deviceId);
    this.#raw.delete(deviceId);
    this.store.setState(({ devices }) => ({
      devices: devices.filter(({ id }) => id !== deviceId),
    }));
    this.#deliver();
  }

  /** Forgets held input, because releases may not be reported from now on. */
  #suspend(): void {
    this.#keyboard.clear();
    this.#mouse.clear();
    for (const deviceId of this.#trackers.keys()) this.#enqueueRelease(deviceId);
    this.#raw.clear();
    this.store.setState({ isListening: false });
    this.#deliver();
  }

  #enqueueRelease(deviceId: DeviceId): void {
    this.#enqueue(deviceId, this.#trackers.get(deviceId)?.releaseAll() ?? []);
  }

  /** Settles whose events these are. Call `#deliver` once the state is consistent. */
  #enqueue(deviceId: DeviceId, changes: readonly ActionChange[]): void {
    if (changes.length === 0) return;
    const player = findSlot(this.store.getState().assignments, deviceId);
    for (const change of changes) this.#queue.push({ ...change, deviceId, player });
  }

  /**
   * Listeners may reassign devices, which causes more events. Those wait for their turn, so
   * that every listener sees every event in order, and never a release before its press.
   */
  #deliver(): void {
    if (this.#isDelivering) return;
    this.#isDelivering = true;
    try {
      for (let event = this.#queue.shift(); event; event = this.#queue.shift()) {
        // A copy, so that a listener added by another one does not get the same event.
        for (const listener of [...this.#actionListeners]) listener(event);
      }
    } finally {
      this.#isDelivering = false;
    }
  }
}
