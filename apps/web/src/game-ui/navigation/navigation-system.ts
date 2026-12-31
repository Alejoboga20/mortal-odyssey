import { flushSync } from 'react-dom';
import { createStore, type StoreApi } from 'zustand/vanilla';

import { emitFeedback } from '../../audio/feedback.ts';
import { displaySystem } from '../../display/index.ts';
import {
  inputSystem,
  LOCAL_PLAYER_SLOTS,
  type ActionEvent,
  type DeviceId,
  type InputReader,
  type LocalPlayerSlot,
  type Vector2,
} from '../../input/index.ts';
import { commandOf, directionOf, type Direction, type UiCommand } from './commands.ts';
import { findNearest, findNeighbor, type Rect } from './spatial.ts';

/**
 * Whose devices may operate a scope. `anyone` includes devices without a player. An empty list means
 * nobody. Who that is comes from the game's state: this system only compares it.
 */
export type ScopeOwner = 'anyone' | readonly LocalPlayerSlot[];

/** Who did something. */
export interface Press {
  /** Null for a device without a player, which only scopes for `anyone` accept. */
  readonly player: LocalPlayerSlot | null;
  readonly deviceId: DeviceId;
}

/** `shared`: one focus for all owners. `each`: every owner has one, for simultaneous choices. */
export type CursorMode = 'shared' | 'each';
export type CursorKey = 'shared' | LocalPlayerSlot;

export interface ScopeOptions {
  readonly owner: ScopeOwner;
  readonly isActive: boolean;
  readonly cursors: CursorMode;
  /** Id of the element that has the focus at first. Otherwise it is the first of the document. */
  readonly initialFocus: string | undefined;
}

interface ScopeIdentity {
  readonly id: string;
  /** Ids of the scopes around it, from the outside, and its own. */
  readonly path: readonly string[];
  readonly isModal: boolean;
  /** Returns to where the focus was when a scope with this id was last shown. */
  readonly remembersFocus: boolean;
  readonly element: HTMLElement;
}

interface Scope extends ScopeIdentity {
  options: ScopeOptions;
}

export type Neighbors = Readonly<Partial<Record<Direction, string>>>;

export interface FocusItem {
  /** Unique in its scope. */
  readonly id: string;
  /** Movement stays among the elements of a region while it can. */
  readonly region: string | null;
  readonly element: HTMLElement;
  /** Disabled elements are skipped. One that is only unavailable is not disabled: it can explain why. */
  readonly isDisabled: () => boolean;
  /** Ids that win over the position on the screen. */
  readonly neighbors: () => Neighbors | undefined;
  readonly press: (press: Press) => void;
  /** Uses up a direction, as a slider does. Returns whether it did. */
  readonly navigate: (direction: Direction) => boolean;
  readonly command: (command: UiCommand) => ((press: Press) => void) | undefined;
}

export interface RegionOptions {
  /** Where the focus goes on entering the region: this element, such as the selected tab. */
  readonly enterAt: string | undefined;
  /** Or where it was before. Otherwise the closest one gets it. */
  readonly remembersFocus: boolean;
}

export interface CommandEntry {
  readonly command: UiCommand;
  /** Null for the owner of the scope. Pausing, for example, may be open to more players. */
  readonly owner: () => ScopeOwner | null;
  readonly run: (press: Press) => void;
}

type Cursors = Readonly<Partial<Record<CursorKey, string>>>;

/** State that changes with a press at most, so React may observe it. */
export interface NavigationState {
  /** Id of the focused element, by scope and cursor. */
  readonly cursors: Readonly<Record<string, Cursors>>;
  /** Scopes that react to input now: active, and not behind a modal one. The last is on top. */
  readonly live: readonly string[];
  /** The device used last, whose controls hints should show. */
  readonly lastDevice: DeviceId | null;
}

const NEUTRAL: Vector2 = { x: 0, y: 0 };
/** How much further a stick must point along one axis than the other to count for it. */
const AXIS_MARGIN = 0.05;

export const isAllowed = (owner: ScopeOwner, player: LocalPlayerSlot | null) =>
  owner === 'anyone' || (player !== null && owner.includes(player));

const rectOf = (element: HTMLElement): Rect => element.getBoundingClientRect();
const isInvisible = ({ left, right, top, bottom }: Rect) => left === right && top === bottom;
const inDocumentOrder = (first: FocusItem, second: FocusItem) =>
  first.element.compareDocumentPosition(second.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
const isEditable = (element: Element | null) =>
  element?.matches('input, select, textarea, [contenteditable]') ?? false;

/**
 * Moves the focus through the interface and hands presses to it, with the actions of the input system.
 * It knows which scope is on top, who may operate it and where the focus is. It has no loop of its own and
 * knows nothing about the game.
 */
export class NavigationSystem {
  readonly store: StoreApi<NavigationState> = createStore<NavigationState>()(() => ({
    cursors: {},
    live: [],
    lastDevice: null,
  }));

  /** The last is on top, apart from modal ones. */
  readonly #scopes: Scope[] = [];
  /** By scope. Kept apart, because React reports children before their parents. */
  readonly #items = new Map<string, Map<string, FocusItem>>();
  readonly #commands = new Map<string, CommandEntry[]>();
  readonly #regions = new Map<string, RegionOptions>();
  /** Where a focused element was when it disappeared, by scope and element. */
  readonly #lost = new Map<string, { rect: Rect; region: string | null }>();
  readonly #lastInRegion = new Map<string, string>();
  readonly #remembered = new Map<string, Cursors>();
  readonly #pressed = new Map<DeviceId, HTMLElement>();
  /** Directions that wait until the stick points clearly at them. */
  readonly #hesitating = new Map<DeviceId, ActionEvent>();

  /** As of the last time everything was settled. */
  #modals: readonly string[] = [];
  #isReconciling = false;
  /** After a change of scopes, the rest of the same input update belongs to the previous screen. */
  #isSettling = false;
  #stopAwaiting: (() => void) | null = null;

  /** Starts reacting to input. Start it after the input system, and before other listeners of CANCEL. */
  start(): () => void {
    const listeners = new AbortController();
    const { signal } = listeners;
    const stops = [
      inputSystem.onAction((event) => {
        this.#onAction(event);
      }),
      inputSystem.store.subscribe((state, previous) => {
        if (state.assignments !== previous.assignments) this.refresh();
      }),
    ];
    // After the input system's own listener, which ignores prevented events.
    window.addEventListener('keydown', this.#onKeyDown, { signal });
    window.addEventListener('mousedown', this.#onMouseDown, { signal, capture: true });
    document.addEventListener('focusin', this.#onFocusIn, { signal });
    return () => {
      listeners.abort();
      for (const stop of stops) stop();
      this.#stopAwaiting?.();
      this.#stopAwaiting = null;
      this.#isSettling = false;
      this.#hesitating.clear();
      this.#remembered.clear();
      this.#lastInRegion.clear();
    };
  }

  // --- What components report ------------------------------------------------------------------------

  addScope(identity: ScopeIdentity, options: ScopeOptions): () => void {
    const scope: Scope = { ...identity, options };
    // Children may have been first. They stay on top.
    const child = this.#scopes.findIndex(({ path }) => path.includes(scope.id));
    this.#scopes.splice(child < 0 ? this.#scopes.length : child, 0, scope);
    const remembered = scope.remembersFocus && this.#remembered.get(scope.id);
    if (remembered) this.#setCursors(scope.id, remembered);
    this.#changeScopes();
    return () => {
      this.#scopes.splice(this.#scopes.indexOf(scope), 1);
      const { [scope.id]: last, ...cursors } = this.store.getState().cursors;
      if (scope.remembersFocus && last) this.#remembered.set(scope.id, last);
      this.store.setState({ cursors });
      this.#changeScopes();
    };
  }

  configureScope(id: string, options: ScopeOptions): void {
    const scope = this.#scopes.find((each) => each.id === id);
    if (!scope) return;
    const { owner, isActive, cursors } = scope.options;
    scope.options = options;
    const isSame =
      isActive === options.isActive &&
      cursors === options.cursors &&
      String(owner) === String(options.owner);
    // A press for one player's turn must not count in the next one.
    if (!isSame) this.#changeScopes();
  }

  addItem(scopeId: string, item: FocusItem): () => void {
    const items = this.#items.get(scopeId) ?? new Map<string, FocusItem>();
    this.#items.set(scopeId, items);
    if (items.has(item.id)) {
      throw new Error(`Two focusable elements of scope "${scopeId}" have the id "${item.id}"`);
    }
    items.set(item.id, item);
    this.refresh();
    return () => {
      if (this.#hasCursor(scopeId, item.id)) {
        this.#lost.set(`${scopeId}/${item.id}`, {
          rect: rectOf(item.element),
          region: item.region,
        });
      }
      items.delete(item.id);
      if (items.size === 0) this.#items.delete(scopeId);
      this.refresh();
    };
  }

  setRegion(id: string, options: RegionOptions): () => void {
    this.#regions.set(id, options);
    return () => this.#regions.delete(id);
  }

  /** The latest handler of a command wins, as its component is usually the more specific one. */
  addCommand(scopeId: string, entry: CommandEntry): () => void {
    const entries = this.#commands.get(scopeId) ?? [];
    this.#commands.set(scopeId, entries);
    entries.push(entry);
    return () => {
      entries.splice(entries.indexOf(entry), 1);
      if (entries.length === 0 && this.#commands.get(scopeId) === entries) {
        this.#commands.delete(scopeId);
      }
    };
  }

  /** Looks again at what may have the focus, once the current changes are done. */
  refresh(): void {
    if (this.#isReconciling) return;
    this.#isReconciling = true;
    queueMicrotask(() => {
      this.#isReconciling = false;
      this.#reconcile();
    });
  }

  // --- What components and screens may ask for -------------------------------------------------------

  /** Moves the focus, for example to the first problem of a form. */
  focus(scopeId: string, itemId: string, cursor: CursorKey = 'shared'): void {
    const item = this.#items.get(scopeId)?.get(itemId);
    if (item && !item.isDisabled()) this.#moveTo(scopeId, cursor, item);
  }

  /** A click, or Enter on an element, which browsers turn into a click. It comes from the keyboard's player. */
  click(scopeId: string, itemId: string): void {
    const press = this.#keyboardPress();
    const scope = this.#scopes.find(({ id }) => id === scopeId);
    const item = this.#items.get(scopeId)?.get(itemId);
    if (!scope || !item || item.isDisabled() || !this.#isReachable(scope)) return;
    if (!isAllowed(scope.options.owner, press.player)) return;
    const key = cursorKey(scope, press.player);
    if (key === null) return;
    this.#moveTo(scopeId, key, item);
    item.press(press);
  }

  /** Runs a command as if its control had been pressed. For hints that are clicked. */
  clickCommand(command: UiCommand): void {
    this.#runCommand(command, this.#keyboardPress());
  }

  /**
   * A player's input for the game behind the interface, such as a board. It is neutral while the
   * interface uses that player's input, so nothing leaks through a menu.
   */
  gameplayInput(slot: LocalPlayerSlot): InputReader {
    const source = inputSystem.player(slot);
    const isOpen = () => !this.isCapturing(slot);
    return {
      phase: (action) => (isOpen() ? source.phase(action) : 'idle'),
      isActive: (action) => isOpen() && source.isActive(action),
      isTriggered: (action) => isOpen() && source.isTriggered(action),
      value: (action) => (isOpen() ? source.value(action) : 0),
      analog: (input) => (isOpen() ? source.analog(input) : NEUTRAL),
    };
  }

  /** Whether the interface uses this player's input: every modal scope does, and those they own. */
  isCapturing(slot: LocalPlayerSlot): boolean {
    return (
      this.#topModal() !== null ||
      this.#scopes.some(({ options }) => options.isActive && isAllowed(options.owner, slot))
    );
  }

  // --- Input -----------------------------------------------------------------------------------------

  #onAction(event: ActionEvent): void {
    const { type, action, deviceId, player } = event;
    if (type === 'released') {
      if (action === 'CONFIRM') this.#showReleased(deviceId);
      return;
    }
    if (type === 'pressed') this.#noteDevice(deviceId);
    if (this.#isSettling) return;

    const direction = directionOf(action);
    if (direction) {
      if (this.#isClear(event)) this.#move(direction, { player, deviceId }, type === 'repeated');
      else if (type === 'pressed') {
        this.#hesitating.set(deviceId, event);
        this.#awaitUpdate();
      }
      return;
    }
    const command = type === 'pressed' ? commandOf(action) : null;
    if (!command) return;
    // The application's own notice is above every screen.
    if (command === 'cancel' && displaySystem.store.getState().fullscreenIssue) return;
    // Done before the next event, so that a second press never meets the previous screen.
    flushSync(() => {
      if (command === 'confirm') this.#confirm({ player, deviceId });
      else this.#runCommand(command, { player, deviceId });
    });
  }

  /** A stick held diagonally means the axis it leans to, not both. */
  #isClear({ action, player }: ActionEvent): boolean {
    const reader = player === null ? inputSystem.application : inputSystem.player(player);
    const { x, y } = reader.analog('NAVIGATION');
    const isHorizontal = action === 'NAVIGATE_LEFT' || action === 'NAVIGATE_RIGHT';
    const [own, other] = isHorizontal ? [x, y] : [y, x];
    // Without a stick, the directional pad decides.
    return Math.abs(own) + AXIS_MARGIN >= Math.abs(other);
  }

  /** Runs with the input's updates, but only while something waits for one. */
  #awaitUpdate(): void {
    this.#stopAwaiting ??= inputSystem.onUpdate(() => {
      this.#isSettling = false;
      this.#retryHesitating();
      if (this.#hesitating.size > 0) return;
      this.#stopAwaiting?.();
      this.#stopAwaiting = null;
    });
  }

  #retryHesitating(): void {
    for (const [deviceId, event] of this.#hesitating) {
      const { player, action } = event;
      const reader = player === null ? inputSystem.application : inputSystem.player(player);
      const direction = directionOf(action);
      if (!reader.isActive(action) || !direction) this.#hesitating.delete(deviceId);
      else if (this.#isClear(event)) {
        this.#hesitating.delete(deviceId);
        this.#move(direction, { player, deviceId }, false);
      }
    }
  }

  readonly #onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    this.#noteDevice(this.#keyboardPress().deviceId);
    if (this.store.getState().live.length === 0) return;
    if (event.key === 'Tab' && this.#topModal()) {
      event.preventDefault();
      this.#cycle(event.shiftKey ? -1 : 1);
      return;
    }
    if (isEditable(document.activeElement)) return;
    const isActivation = ['Enter', 'NumpadEnter', 'Space'].includes(event.code);
    // Arrows move the focus instead of scrolling. A held key must not click again and again, nor click
    // what gets the focus next.
    if (event.code.startsWith('Arrow') || (isActivation && event.repeat)) event.preventDefault();
  };

  readonly #onMouseDown = () => {
    this.#noteDevice(this.#keyboardPress().deviceId);
  };

  /** Follows the browser's own focus: Tab, a click, or a screen reader. */
  readonly #onFocusIn = (event: FocusEvent) => {
    const element =
      event.target instanceof Element ? event.target.closest('[data-focus-id]') : null;
    if (!element) return;
    for (const scope of this.#scopes) {
      const items = this.#items.get(scope.id)?.values() ?? [];
      const item = [...items].find((each) => each.element === element);
      if (!item) continue;
      const { player } = this.#keyboardPress();
      const key = cursorKey(scope, player);
      if (key !== null && isAllowed(scope.options.owner, player) && this.#isReachable(scope)) {
        this.#setCursor(scope.id, key, item);
      } else if (key === null || this.#cursor(scope.id, key) !== item.id) {
        this.refresh();
      }
      return;
    }
  };

  // --- Reactions -------------------------------------------------------------------------------------

  #move(direction: Direction, press: Press, isRepeated: boolean): void {
    for (const scope of this.#candidates()) {
      const key = cursorKey(scope, press.player);
      if (key === null || !isAllowed(scope.options.owner, press.player)) continue;
      const item = this.#focusedItem(scope, key);
      if (!item) return;
      let wasUsed = false;
      flushSync(() => {
        wasUsed = item.navigate(direction);
      });
      if (wasUsed) {
        if (!isRepeated) emitFeedback('navigate');
        return;
      }
      const target = this.#neighbor(scope, key, item, direction);
      if (!target) return;
      flushSync(() => {
        this.#moveTo(scope.id, key, target);
      });
      emitFeedback('navigate');
      return;
    }
  }

  #confirm(press: Press): void {
    for (const scope of this.#candidates()) {
      const key = cursorKey(scope, press.player);
      if (key === null || !isAllowed(scope.options.owner, press.player)) continue;
      const item = this.#focusedItem(scope, key);
      if (!item) return;
      this.#showReleased(press.deviceId);
      this.#pressed.set(press.deviceId, item.element);
      item.element.setAttribute('data-pressed', '');
      item.press(press);
      return;
    }
  }

  #runCommand(command: UiCommand, press: Press): void {
    for (const scope of this.#candidates()) {
      const run = this.#handler(scope, command, press.player);
      if (!run) continue;
      const isTab = command === 'previousTab' || command === 'nextTab';
      emitFeedback(isTab ? 'navigate' : command === 'cancel' ? 'cancel' : 'confirm');
      run(press);
      return;
    }
  }

  #handler(scope: Scope, command: UiCommand, player: LocalPlayerSlot | null) {
    const key = cursorKey(scope, player);
    if (key !== null && isAllowed(scope.options.owner, player)) {
      const own = this.#focusedItem(scope, key)?.command(command);
      if (own) return own;
    }
    return this.#commands
      .get(scope.id)
      ?.findLast(
        (entry) =>
          entry.command === command && isAllowed(entry.owner() ?? scope.options.owner, player),
      )?.run;
  }

  #neighbor(scope: Scope, key: CursorKey, item: FocusItem, direction: Direction): FocusItem | null {
    const explicit = item.neighbors()?.[direction];
    const chosen = explicit === undefined ? undefined : this.#items.get(scope.id)?.get(explicit);
    if (chosen && !chosen.isDisabled()) return chosen;

    const from = rectOf(item.element);
    const others = this.#placed(scope.id).filter((each) => each.item !== item);
    if (item.region !== null) {
      const siblings = others.filter((each) => each.item.region === item.region);
      const sibling = findNeighbor(from, siblings, direction);
      if (sibling) return sibling.item;
    }
    const outside = others.filter(
      (each) => item.region === null || each.item.region !== item.region,
    );
    const next = findNeighbor(from, outside, direction)?.item;
    return next ? this.#entrance(scope.id, key, next) : null;
  }

  /** The element that gets the focus when it enters the region of another one. */
  #entrance(scopeId: string, key: CursorKey, item: FocusItem): FocusItem {
    const region = item.region === null ? undefined : this.#regions.get(item.region);
    if (!region) return item;
    const last = region.remembersFocus
      ? this.#lastInRegion.get(`${scopeId}/${String(key)}/${item.region}`)
      : undefined;
    const wanted = region.enterAt ?? last;
    const entrance = wanted === undefined ? undefined : this.#items.get(scopeId)?.get(wanted);
    return entrance && !entrance.isDisabled() ? entrance : item;
  }

  /** Next or previous element of the modal scope, as Tab does in a document. */
  #cycle(step: 1 | -1): void {
    const { player } = this.#keyboardPress();
    for (const scope of this.#candidates()) {
      const key = cursorKey(scope, player);
      if (key === null || !isAllowed(scope.options.owner, player)) continue;
      const items = this.#available(scope.id);
      const index = items.findIndex(({ id }) => id === this.#cursor(scope.id, key));
      const next = items.at((index + step) % items.length);
      if (next) this.#moveTo(scope.id, key, next);
      return;
    }
  }

  // --- Scopes ----------------------------------------------------------------------------------------

  #topModal(): Scope | null {
    return this.#scopes.findLast(({ isModal, options }) => isModal && options.isActive) ?? null;
  }

  /** Not behind a modal scope. */
  #isReachable(scope: Scope): boolean {
    const modal = this.#topModal();
    return !modal || scope.path.includes(modal.id);
  }

  /** Scopes that may react, from the top. */
  #candidates(): Scope[] {
    return this.#scopes
      .filter((scope) => scope.options.isActive && this.#isReachable(scope))
      .reverse();
  }

  #changeScopes(): void {
    inputSystem.interrupt();
    this.#isSettling = true;
    this.#hesitating.clear();
    this.#awaitUpdate();
    this.refresh();
  }

  /** Makes the state agree with what the components reported. */
  #reconcile(): void {
    const modals = this.#scopes
      .filter(({ isModal, options }) => isModal && options.isActive)
      .map(({ id }) => id);
    if (modals.some((id) => !this.#modals.includes(id))) emitFeedback('open');
    else if (modals.length < this.#modals.length) emitFeedback('close');
    this.#modals = modals;
    for (const scope of this.#scopes) {
      scope.element.toggleAttribute('inert', !this.#isReachable(scope));
    }

    const live = this.#candidates().reverse();
    for (const scope of live) {
      const cursors: Partial<Record<CursorKey, string>> = {};
      for (const key of cursorKeys(scope)) {
        const item = this.#focusedItem(scope, key) ?? this.#fallback(scope, key);
        if (item) cursors[key] = item.id;
      }
      this.#setCursors(scope.id, cursors);
    }
    this.#lost.clear();
    const ids = live.map(({ id }) => id);
    if (String(ids) !== String(this.store.getState().live)) this.store.setState({ live: ids });
    this.#followWithDocument();
  }

  /** What gets the focus when nothing has it, or when its element is gone. */
  #fallback(scope: Scope, key: CursorKey): FocusItem | null {
    const previousId = this.#cursor(scope.id, key);
    const previous = previousId === null ? undefined : this.#items.get(scope.id)?.get(previousId);
    const lost = previous
      ? { rect: rectOf(previous.element), region: previous.region }
      : this.#lost.get(`${scope.id}/${previousId}`);
    if (lost && !isInvisible(lost.rect)) {
      const placed = this.#placed(scope.id);
      const siblings = placed.filter(({ item }) => item.region === lost.region);
      const nearest = findNearest(lost.rect, siblings) ?? findNearest(lost.rect, placed);
      if (nearest) return nearest.item;
    }
    const available = this.#available(scope.id);
    return available.find(({ id }) => id === scope.options.initialFocus) ?? available[0] ?? null;
  }

  // --- Focus -----------------------------------------------------------------------------------------

  #available(scopeId: string): FocusItem[] {
    return [...(this.#items.get(scopeId)?.values() ?? [])]
      .filter((item) => !item.isDisabled())
      .sort(inDocumentOrder);
  }

  #placed(scopeId: string): { item: FocusItem; rect: Rect }[] {
    return this.#available(scopeId)
      .map((item) => ({ item, rect: rectOf(item.element) }))
      .filter(({ rect }) => !isInvisible(rect));
  }

  #cursor(scopeId: string, key: CursorKey): string | null {
    return this.store.getState().cursors[scopeId]?.[key] ?? null;
  }

  #hasCursor(scopeId: string, itemId: string): boolean {
    return Object.values(this.store.getState().cursors[scopeId] ?? {}).includes(itemId);
  }

  #focusedItem(scope: Scope, key: CursorKey): FocusItem | null {
    const id = this.#cursor(scope.id, key);
    const item = id === null ? undefined : this.#items.get(scope.id)?.get(id);
    return item && !item.isDisabled() ? item : null;
  }

  #setCursors(scopeId: string, next: Cursors): void {
    const { cursors } = this.store.getState();
    if (JSON.stringify(cursors[scopeId] ?? {}) === JSON.stringify(next)) return;
    this.store.setState({ cursors: { ...cursors, [scopeId]: next } });
  }

  #setCursor(scopeId: string, key: CursorKey, item: FocusItem): void {
    this.#setCursors(scopeId, { ...this.store.getState().cursors[scopeId], [key]: item.id });
    if (item.region !== null) {
      this.#lastInRegion.set(`${scopeId}/${String(key)}/${item.region}`, item.id);
    }
  }

  #moveTo(scopeId: string, key: CursorKey, item: FocusItem): void {
    this.#setCursor(scopeId, key, item);
    this.#followWithDocument();
    item.element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /**
   * Gives the browser's focus to the element that has ours, for the keyboard and for screen readers. There
   * is only one, so with a cursor per player it follows the player with the keyboard.
   */
  #followWithDocument(): void {
    const active = document.activeElement;
    if (isEditable(active) && !active?.closest('[inert]')) return;
    const { player } = this.#keyboardPress();
    for (const scope of this.#candidates()) {
      const key = cursorKey(scope, player);
      const item = key === null ? null : this.#focusedItem(scope, key);
      if (!item) continue;
      if (active !== item.element) item.element.focus({ preventScroll: true });
      return;
    }
  }

  // --- Devices ---------------------------------------------------------------------------------------

  #keyboardPress(): Press {
    const { devices, assignments } = inputSystem.store.getState();
    const deviceId = devices.find(({ kind }) => kind === 'keyboard-mouse')?.id ?? '';
    const player = LOCAL_PLAYER_SLOTS.find((slot) => assignments[slot]?.deviceId === deviceId);
    return { player: player ?? null, deviceId };
  }

  #noteDevice(lastDevice: DeviceId): void {
    if (this.store.getState().lastDevice !== lastDevice) this.store.setState({ lastDevice });
  }

  #showReleased(deviceId: DeviceId): void {
    this.#pressed.get(deviceId)?.removeAttribute('data-pressed');
    this.#pressed.delete(deviceId);
  }
}

/** Null for a device without a player where every player has a cursor. */
const cursorKey = (scope: Scope, player: LocalPlayerSlot | null): CursorKey | null =>
  scope.options.cursors === 'shared' ? 'shared' : player;

function cursorKeys({ options }: Scope): readonly CursorKey[] {
  if (options.cursors === 'shared') return ['shared'];
  if (options.owner !== 'anyone') return options.owner;
  const { assignments } = inputSystem.store.getState();
  return LOCAL_PLAYER_SLOTS.filter((slot) => assignments[slot] !== null);
}

/** The application's only instance. The application shell starts it. */
export const navigation = new NavigationSystem();
