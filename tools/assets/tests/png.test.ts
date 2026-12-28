import { deflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { ICON_SIZE, iconProblem, readPng } from '../src/png.ts';

/** A PNG whose alpha comes from a function. Checksums are left empty: nobody reads them. */
function createPng(size: number, alphaAt: (x: number, y: number) => number, hasAlpha = true) {
  const channels = hasAlpha ? 4 : 3;
  const data = Buffer.alloc(size * (size * channels + 1));
  if (hasAlpha) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        data[y * (size * channels + 1) + 1 + x * channels + 3] = alphaAt(x, y);
      }
    }
  }
  const chunk = (name: string, content: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(content.length);
    return Buffer.concat([length, Buffer.from(name), content, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, hasAlpha ? 6 : 2], 8);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const inside = (x: number, y: number) => (x > 20 && y > 20 && x < 200 && y < 200 ? 255 : 0);

describe('iconProblem', () => {
  it('accepts an item with transparent surroundings', () => {
    const png = createPng(ICON_SIZE, inside);
    expect(readPng(png).alpha?.[100 * ICON_SIZE + 100]).toBe(255);
    expect(iconProblem(png)).toBeNull();
  });

  it.each([
    ['another size', createPng(128, inside), '128 × 128'],
    ['no transparency', createPng(ICON_SIZE, inside, false), 'no transparency'],
    ['a background', createPng(ICON_SIZE, () => 255), 'border'],
    ['nothing in it', createPng(ICON_SIZE, () => 0), 'empty'],
    ['another format', Buffer.from('RIFF....WEBP, not a PNG at all, really'), 'Not a PNG'],
  ])('rejects %s', (_, file, reason) => {
    expect(iconProblem(file)).toContain(reason);
  });
});
