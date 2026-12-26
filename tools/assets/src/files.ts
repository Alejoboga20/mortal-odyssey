import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const sha256 = (bytes: Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex');

export const readIfExists = (file: string): Buffer | null =>
  existsSync(file) ? readFileSync(file) : null;

/** JSON as the tools write it: the same content always gives the same bytes. */
export const toJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** Copies, because the temporary directory may be on another disk. */
export function install(from: string, to: string): void {
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
}

/** Blender only writes here, so a failure never damages an existing asset. */
export async function withStagingDirectory<T>(use: (directory: string) => Promise<T>): Promise<T> {
  const directory = mkdtempSync(path.join(tmpdir(), 'asset-'));
  try {
    return await use(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const PNG_SIGNATURE_LENGTH = 8;
const RENDER_NOTES = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

/** Removes text such as render times, which would change the file on every render. */
export function stripPngNotes(png: Buffer): Buffer {
  const kept = [png.subarray(0, PNG_SIGNATURE_LENGTH)];
  for (let offset = PNG_SIGNATURE_LENGTH; offset + 12 <= png.length;) {
    // Length, type, data and checksum.
    const end = offset + 12 + png.readUInt32BE(offset);
    const type = png.toString('latin1', offset + 4, offset + 8);
    if (!RENDER_NOTES.has(type)) kept.push(png.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat(kept);
}
