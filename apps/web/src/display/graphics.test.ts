import { describe, expect, it } from 'vitest';

import { renderPixelRatio, resolveGraphicsSettings } from './graphics.ts';

const FULL_HD = { width: 1920, height: 1080 };
const UHD = { width: 3840, height: 2160 };
const MACBOOK = { width: 1728, height: 1117 };

describe('renderPixelRatio', () => {
  it.each([
    // A 4K TV without scaling: the cost is limited, not the viewport.
    ['low', UHD, 1, 0.5],
    ['medium', UHD, 1, 2 / 3],
    ['high', UHD, 1, 1],
    // The same TV with the operating system at 200%.
    ['low', FULL_HD, 2, 1],
    ['medium', FULL_HD, 2, 4 / 3],
    ['high', FULL_HD, 2, 2],
    // Never more than the screen has.
    ['high', FULL_HD, 1, 1],
  ] as const)(
    '%s at %o with ratio %d renders at %d',
    (quality, size, devicePixelRatio, expected) => {
      const settings = resolveGraphicsSettings(quality, 1);
      expect(renderPixelRatio(settings, size, devicePixelRatio)).toBeCloseTo(expected);
    },
  );

  it('limits high-density screens by default', () => {
    const ratio = renderPixelRatio(resolveGraphicsSettings('medium', 1), MACBOOK, 2);
    expect(MACBOOK.width * MACBOOK.height * ratio ** 2).toBeLessThanOrEqual(2560 * 1440 + 1);
  });

  it('applies the render scale after the limits', () => {
    expect(renderPixelRatio(resolveGraphicsSettings('high', 0.5), UHD, 1)).toBe(0.5);
  });

  it('accepts a surface without size', () => {
    const size = { width: 0, height: 0 };
    expect(renderPixelRatio(resolveGraphicsSettings('low', 1), size, 2)).toBe(1);
  });
});
