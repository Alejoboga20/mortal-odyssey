import type { Direction } from './commands.ts';

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Placed {
  readonly rect: Rect;
}

/** Edges that touch or overlap by this much, in pixels, still count as one after the other. */
const TOLERANCE = 2;

interface Span {
  readonly start: number;
  readonly end: number;
}
const middle = ({ start, end }: Span) => (start + end) / 2;

/** The rectangle as seen by someone who walks in the direction: how far ahead, and how far aside. */
function turn(rect: Rect, direction: Direction): { ahead: Span; aside: Span } {
  // Whole pixels, so that rounding in the browser cannot decide between equals.
  const [left, top, right, bottom] = [rect.left, rect.top, rect.right, rect.bottom].map(
    Math.round,
  ) as [number, number, number, number];
  const horizontal = { start: left, end: right };
  const vertical = { start: top, end: bottom };
  switch (direction) {
    case 'right':
      return { ahead: horizontal, aside: vertical };
    case 'left':
      return { ahead: { start: -right, end: -left }, aside: vertical };
    case 'down':
      return { ahead: vertical, aside: horizontal };
    case 'up':
      return { ahead: { start: -bottom, end: -top }, aside: horizontal };
  }
}

/**
 * The next element in a direction, or null. What lies straight ahead comes first, the closest before the
 * others. Otherwise something ahead but aside will do. Equals keep the order in which they are given, so
 * the same layout always gives the same answer.
 */
export function findNeighbor<T extends Placed>(
  from: Rect,
  candidates: readonly T[],
  direction: Direction,
): T | null {
  const origin = turn(from, direction);
  let best: { candidate: T; score: readonly number[] } | null = null;
  for (const candidate of candidates) {
    const { ahead, aside } = turn(candidate.rect, direction);
    if (ahead.start < origin.ahead.end - TOLERANCE || middle(ahead) <= middle(origin.ahead)) {
      continue;
    }
    const distance = Math.max(0, ahead.start - origin.ahead.end);
    const detour = Math.max(aside.start - origin.aside.end, origin.aside.start - aside.end);
    const score = [
      detour < 0 ? 0 : 1,
      detour < 0 ? distance : distance + 2 * detour,
      Math.abs(middle(aside) - middle(origin.aside)),
    ];
    if (!best || isLess(score, best.score)) best = { candidate, score };
  }
  return best?.candidate ?? null;
}

function isLess(first: readonly number[], second: readonly number[]): boolean {
  for (const [index, value] of first.entries()) {
    const other = second[index] ?? 0;
    if (value !== other) return value < other;
  }
  return false;
}

/** The element whose center is closest, or null. */
export function findNearest<T extends Placed>(from: Rect, candidates: readonly T[]): T | null {
  const distance = ({ left, right, top, bottom }: Rect) =>
    Math.hypot(left + right - from.left - from.right, top + bottom - from.top - from.bottom);
  let best: T | null = null;
  for (const candidate of candidates) {
    if (!best || distance(candidate.rect) < distance(best.rect)) best = candidate;
  }
  return best;
}
