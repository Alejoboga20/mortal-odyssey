import type { Vector2 } from '../types.ts';
import { isOnInteractiveElement } from './dom-target.ts';

export type MouseButton = 'LEFT' | 'MIDDLE' | 'RIGHT';

export interface MouseState {
  readonly buttons: ReadonlySet<MouseButton>;
  readonly pointer: Vector2;
  readonly scroll: Vector2;
}

/** Indexed by `MouseEvent.button`. */
const BUTTONS: readonly MouseButton[] = ['LEFT', 'MIDDLE', 'RIGHT'];
/** Bits of `MouseEvent.buttons`, which uses a different order. */
const BUTTON_BITS: Record<MouseButton, number> = { LEFT: 1, RIGHT: 2, MIDDLE: 4 };
/** Approximate wheel notch per `WheelEvent.deltaMode`: pixels, lines, pages. */
const NOTCH_SIZES = [100, 3, 1];

const CENTER: Vector2 = { x: 0, y: 0 };

/** Collects mouse events between updates. */
export class MouseAdapter {
  readonly #down = new Set<MouseButton>();
  readonly #tapped = new Set<MouseButton>();
  #pointer = CENTER;
  #scroll = { x: 0, y: 0 };

  attach(signal: AbortSignal): void {
    window.addEventListener('mousedown', this.#onMouseDown, { signal });
    window.addEventListener('mouseup', this.#onMouseUp, { signal, capture: true });
    window.addEventListener('mousemove', this.#onMouseMove, { signal, capture: true });
    window.addEventListener('contextmenu', this.#onContextMenu, { signal });
    window.addEventListener('wheel', this.#onWheel, { signal, passive: true });
  }

  /** Buttons down or clicked, and the wheel movement, since the last read. */
  read(): MouseState {
    const state = {
      buttons: new Set([...this.#down, ...this.#tapped]),
      pointer: this.#pointer,
      scroll: this.#scroll,
    };
    this.#tapped.clear();
    this.#scroll = { x: 0, y: 0 };
    return state;
  }

  clear(): void {
    this.#down.clear();
    this.#tapped.clear();
    this.#scroll = { x: 0, y: 0 };
  }

  readonly #onMouseDown = (event: MouseEvent) => {
    const button = BUTTONS[event.button];
    if (!button || event.defaultPrevented || isOnInteractiveElement(event)) return;
    this.#down.add(button);
    this.#tapped.add(button);
  };

  readonly #onMouseUp = (event: MouseEvent) => {
    const button = BUTTONS[event.button];
    if (button) this.#down.delete(button);
  };

  readonly #onMouseMove = (event: MouseEvent) => {
    this.#pointer = {
      x: (event.clientX / window.innerWidth) * 2 - 1,
      y: 1 - (event.clientY / window.innerHeight) * 2,
    };
    // A release outside the window may never be reported.
    for (const button of this.#down) {
      if (!(event.buttons & BUTTON_BITS[button])) this.#down.delete(button);
    }
  };

  /** While the browser's menu is open the release is not reported. */
  readonly #onContextMenu = (event: MouseEvent) => {
    if (!event.defaultPrevented) this.#down.clear();
  };

  readonly #onWheel = (event: WheelEvent) => {
    const notch = NOTCH_SIZES[event.deltaMode] ?? 1;
    this.#scroll = {
      x: this.#scroll.x + event.deltaX / notch,
      y: this.#scroll.y - event.deltaY / notch,
    };
  };
}
