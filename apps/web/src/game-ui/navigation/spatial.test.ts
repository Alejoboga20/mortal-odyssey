import { describe, expect, it } from 'vitest';

import { findNearest, findNeighbor } from './spatial.ts';

const at = (name: string, left: number, top: number, width = 80, height = 80) => ({
  name,
  rect: { left, top, right: left + width, bottom: top + height },
});
const grid = [0, 1, 2, 3, 4, 5].map((index) =>
  at(String(index), (index % 3) * 100, Math.floor(index / 3) * 100),
);
const from = (name: string, items = grid) => {
  const origin = items.find((item) => item.name === name);
  if (!origin) throw new Error(name);
  return (direction: 'up' | 'down' | 'left' | 'right') =>
    findNeighbor(
      origin.rect,
      items.filter((item) => item !== origin),
      direction,
    )?.name ?? null;
};

describe('findNeighbor', () => {
  it('walks a grid, and stops at its edges', () => {
    const go = from('1');
    expect([go('left'), go('right'), go('down'), go('up')]).toEqual(['0', '2', '4', null]);
    expect(from('5')('right')).toBeNull();
  });

  it('prefers what is straight ahead to something closer aside', () => {
    const items = [at('a', 0, 0), at('aside', 100, 90), at('ahead', 300, 0)];
    expect(from('a', items)('right')).toBe('ahead');
  });

  it('takes something aside when nothing is straight ahead', () => {
    expect(from('5', [at('5', 200, 100), at('last', 0, 200)])('down')).toBe('last');
  });

  it('gives the first of equals, so that the answer never changes', () => {
    const items = [at('wide', 0, 0, 180), at('left', 0, 100), at('right', 100, 100)];
    expect(from('wide', items)('down')).toBe('left');
  });
});

it('findNearest compares centers', () => {
  expect(findNearest(at('', 110, 0).rect, grid)?.name).toBe('1');
  expect(findNearest(at('', 0, 0).rect, [])).toBeNull();
});
