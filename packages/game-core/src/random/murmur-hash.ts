import type { StateWords } from './types.js';

const C1 = 0x239b961b;
const C2 = 0xab0e9789;
const C3 = 0x38b34ae5;
const C4 = 0xa1e38b93;

/**
 * MurmurHash3_x86_128 by Austin Appleby, a non-cryptographic hash:
 * https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp
 */
export function murmurHash3(bytes: Uint8Array, seed: number): StateWords {
  // Zero padding is equivalent to the reference's handling of the last, incomplete block: a zero
  // word mixes to zero and leaves the hash unchanged.
  const padded = new Uint8Array(Math.ceil(bytes.length / 16) * 16);
  padded.set(bytes);
  const view = new DataView(padded.buffer);
  const completeLength = bytes.length - (bytes.length % 16);

  let h1 = seed;
  let h2 = seed;
  let h3 = seed;
  let h4 = seed;

  for (let offset = 0; offset < padded.length; offset += 16) {
    const complete = offset < completeLength;

    h1 ^= mixWord(view.getUint32(offset, true), C1, 15, C2);
    if (complete) h1 = (Math.imul(rotateLeft(h1, 19) + h2, 5) + 0x561ccd1b) | 0;

    h2 ^= mixWord(view.getUint32(offset + 4, true), C2, 16, C3);
    if (complete) h2 = (Math.imul(rotateLeft(h2, 17) + h3, 5) + 0x0bcaa747) | 0;

    h3 ^= mixWord(view.getUint32(offset + 8, true), C3, 17, C4);
    if (complete) h3 = (Math.imul(rotateLeft(h3, 15) + h4, 5) + 0x96cd1c35) | 0;

    h4 ^= mixWord(view.getUint32(offset + 12, true), C4, 18, C1);
    if (complete) h4 = (Math.imul(rotateLeft(h4, 13) + h1, 5) + 0x32ac3b17) | 0;
  }

  const mixed = mixTogether([
    h1 ^ bytes.length,
    h2 ^ bytes.length,
    h3 ^ bytes.length,
    h4 ^ bytes.length,
  ]);
  return mixTogether([
    finalMix(mixed[0]),
    finalMix(mixed[1]),
    finalMix(mixed[2]),
    finalMix(mixed[3]),
  ]);
}

function mixWord(word: number, first: number, bits: number, second: number): number {
  return Math.imul(rotateLeft(Math.imul(word, first), bits), second);
}

function mixTogether([h1, h2, h3, h4]: StateWords): StateWords {
  const sum = (h1 + h2 + h3 + h4) >>> 0;
  return [sum, (h2 + sum) >>> 0, (h3 + sum) >>> 0, (h4 + sum) >>> 0];
}

function finalMix(hash: number): number {
  let h = hash;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function rotateLeft(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits));
}
