/** Binary heap. `isBefore` must be a strict total order for the result to be deterministic. */
export class PriorityQueue<T> {
  private readonly items: T[] = [];

  constructor(private readonly isBefore: (a: T, b: T) => boolean) {}

  push(item: T): void {
    let index = this.items.length;
    while (index > 0) {
      const parentIndex = (index - 1) >> 1;
      const parent = this.items[parentIndex] as T;
      if (!this.isBefore(item, parent)) break;
      this.items[index] = parent;
      index = parentIndex;
    }
    this.items[index] = item;
  }

  pop(): T | undefined {
    const first = this.items[0];
    const last = this.items.pop();
    if (last === undefined || this.items.length === 0) return first;

    let index = 0;
    for (;;) {
      let childIndex = 2 * index + 1;
      if (childIndex >= this.items.length) break;
      const right = childIndex + 1;
      if (
        right < this.items.length &&
        this.isBefore(this.items[right] as T, this.items[childIndex] as T)
      ) {
        childIndex = right;
      }
      const child = this.items[childIndex] as T;
      if (!this.isBefore(child, last)) break;
      this.items[index] = child;
      index = childIndex;
    }
    this.items[index] = last;
    return first;
  }
}
