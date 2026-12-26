import { isInEditableElement, isOnInteractiveElement } from './dom-target.ts';

/** Collects key events between updates. */
export class KeyboardAdapter {
  readonly #down = new Set<string>();
  /** Pressed since the last read, so that a tap shorter than one update is not lost. */
  readonly #tapped = new Set<string>();

  attach(signal: AbortSignal): void {
    window.addEventListener('keydown', this.#onKeyDown, { signal });
    // Captured, so that nothing on the page can hide a release.
    window.addEventListener('keyup', this.#onKeyUp, { signal, capture: true });
    window.addEventListener('contextmenu', this.#onContextMenu, { signal });
  }

  /** `KeyboardEvent.code` of the keys that are down or were tapped since the last read. */
  read(): ReadonlySet<string> {
    const keys = new Set([...this.#down, ...this.#tapped]);
    this.#tapped.clear();
    return keys;
  }

  clear(): void {
    this.#down.clear();
    this.#tapped.clear();
  }

  readonly #onKeyDown = (event: KeyboardEvent) => {
    // Repeats come from the operating system; the input system has its own.
    if (event.repeat || event.defaultPrevented) return;
    // Browser shortcuts, such as Ctrl+P.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isInEditableElement(event)) return;
    const activatesControl = ['Enter', 'NumpadEnter', 'Space'].includes(event.code);
    if (activatesControl && isOnInteractiveElement(event)) return;

    this.#down.add(event.code);
    this.#tapped.add(event.code);
  };

  readonly #onKeyUp = (event: KeyboardEvent) => {
    this.#down.delete(event.code);
    // macOS does not report the release of other keys while Command is down.
    if (event.key === 'Meta') this.#down.clear();
  };

  /** While the browser's menu is open releases are not reported. */
  readonly #onContextMenu = (event: MouseEvent) => {
    if (!event.defaultPrevented) this.#down.clear();
  };
}
