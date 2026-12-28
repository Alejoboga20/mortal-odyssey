interface Change<Control> {
  readonly control: Control;
  readonly isDown: boolean;
}

/**
 * Keeps presses and releases in order between updates. Each control changes at most once per read, so
 * that a tap shorter than one update is not lost, and two taps between updates stay two.
 */
export class PressQueue<Control> {
  readonly #changes: Change<Control>[] = [];
  /** According to the events so far. */
  readonly #down = new Set<Control>();
  /** According to the last read. */
  readonly #reported = new Set<Control>();

  get down(): ReadonlySet<Control> {
    return this.#down;
  }

  press(control: Control): void {
    if (this.#down.has(control)) return;
    this.#down.add(control);
    this.#changes.push({ control, isDown: true });
  }

  release(control: Control): void {
    if (this.#down.delete(control)) this.#changes.push({ control, isDown: false });
  }

  releaseAll(): void {
    for (const control of [...this.#down]) this.release(control);
  }

  /** The controls that are down. What follows a second change of one control waits for the next read. */
  read(): ReadonlySet<Control> {
    const changed = new Set<Control>();
    for (let next = this.#changes[0]; next && !changed.has(next.control); next = this.#changes[0]) {
      this.#changes.shift();
      changed.add(next.control);
      if (next.isDown) this.#reported.add(next.control);
      else this.#reported.delete(next.control);
    }
    return new Set(this.#reported);
  }

  /** Forgets everything, including changes that were not read yet. */
  clear(): void {
    this.#changes.length = 0;
    this.#down.clear();
    this.#reported.clear();
  }
}
