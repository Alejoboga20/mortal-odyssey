import { isInEditableElement, isOnInteractiveElement } from './dom-target.ts';
import { PressQueue } from './press-queue.ts';

/** Collects key events between updates. */
export class KeyboardAdapter {
  readonly #keys = new PressQueue<string>();

  attach(signal: AbortSignal): void {
    window.addEventListener('keydown', this.#onKeyDown, { signal });
    // Captured, so that nothing on the page can hide a release.
    window.addEventListener('keyup', this.#onKeyUp, { signal, capture: true });
    window.addEventListener('contextmenu', this.#onContextMenu, { signal });
  }

  /** `KeyboardEvent.code` of the keys that are down. A tap since the last read counts for one read. */
  read(): ReadonlySet<string> {
    return this.#keys.read();
  }

  clear(): void {
    this.#keys.clear();
  }

  readonly #onKeyDown = (event: KeyboardEvent) => {
    // Repeats come from the operating system; the input system has its own.
    if (event.repeat || event.defaultPrevented) return;
    // Browser shortcuts, such as Ctrl+P.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isInEditableElement(event)) return;
    const activatesControl = ['Enter', 'NumpadEnter', 'Space'].includes(event.code);
    if (activatesControl && isOnInteractiveElement(event)) return;

    this.#keys.press(event.code);
  };

  readonly #onKeyUp = (event: KeyboardEvent) => {
    this.#keys.release(event.code);
    // macOS does not report the release of other keys while Command is down.
    if (event.key === 'Meta') this.#keys.releaseAll();
  };

  /** While the browser's menu is open releases are not reported. */
  readonly #onContextMenu = (event: MouseEvent) => {
    if (!event.defaultPrevented) this.#keys.releaseAll();
  };
}
