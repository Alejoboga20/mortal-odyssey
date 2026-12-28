import { inflateSync } from 'node:zlib';

export interface Png {
  width: number;
  height: number;
  /** One value from 0 to 255 per pixel, row by row. Null when the image has no transparency. */
  alpha: Uint8Array | null;
}

const COLOR_WITH_ALPHA = 6;

/** Reads the size and transparency of a PNG with 8 bits per channel, as Blender writes them. */
export function readPng(file: Buffer): Png {
  if (file.length < 33 || file.toString('latin1', 1, 4) !== 'PNG') throw new Error('Not a PNG');
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  if (file[25] !== COLOR_WITH_ALPHA) return { width, height, alpha: null };
  if (file[24] !== 8) throw new Error('Only PNG files with 8 bits per channel are supported');

  const parts: Buffer[] = [];
  for (let offset = 8; offset + 12 <= file.length;) {
    const length = file.readUInt32BE(offset);
    if (file.toString('latin1', offset + 4, offset + 8) === 'IDAT') {
      parts.push(file.subarray(offset + 8, offset + 8 + length));
    }
    offset += 12 + length;
  }
  const data = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  const at = (index: number) => pixels[index] ?? 0;
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const filter = data[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const index = y * stride + x;
      const left = x >= 4 ? at(index - 4) : 0;
      const up = y > 0 ? at(index - stride) : 0;
      const corner = x >= 4 && y > 0 ? at(index - stride - 4) : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) guess = paeth(left, up, corner);
      pixels[index] = (data[y * (stride + 1) + 1 + x] ?? 0) + guess;
      if (x % 4 === 3) alpha[y * width + (x >> 2)] = at(index);
    }
  }
  return { width, height, alpha };
}

function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const [a, b, c] = [left, up, corner].map((each) => Math.abs(estimate - each)) as [
    number,
    number,
    number,
  ];
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
}

export const ICON_SIZE = 256;

/** What is wrong with an inventory icon, if anything: size, transparency, margin, content. */
export function iconProblem(file: Buffer): string | null {
  let png: Png;
  try {
    png = readPng(file);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const { width, height, alpha } = png;
  if (width !== ICON_SIZE || height !== ICON_SIZE) {
    return `It is ${width} × ${height}, expected ${ICON_SIZE} × ${ICON_SIZE}`;
  }
  if (!alpha) return 'It has no transparency';
  const isBorder = (index: number) =>
    index < width ||
    index >= width * (height - 1) ||
    index % width === 0 ||
    index % width === width - 1;
  if (alpha.some((value, index) => value > 0 && isBorder(index))) {
    return 'Its border is not transparent: the item is cut off, or there is a background';
  }
  if (!alpha.some((value) => value === 255)) return 'It is empty';
  return null;
}
