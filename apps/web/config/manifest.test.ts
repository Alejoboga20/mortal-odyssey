import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const root = path.join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file));

/** What Chromium requires to install an application, plus what this project sets. */
const manifestSchema = z.object({
  id: z.literal('/'),
  name: z.literal('Mortal Odyssey'),
  short_name: z.string().min(1),
  description: z.string().min(1),
  start_url: z.literal('/'),
  scope: z.literal('/'),
  display: z.literal('standalone'),
  theme_color: z.string().regex(/^#[0-9a-f]{6}$/),
  background_color: z.string().regex(/^#[0-9a-f]{6}$/),
  icons: z.array(
    z.object({
      src: z.string().startsWith('/'),
      sizes: z.string().regex(/^\d+x\d+$/),
      type: z.literal('image/png'),
      purpose: z.enum(['any', 'maskable']),
    }),
  ),
});

describe('web application manifest', () => {
  const manifest = manifestSchema.parse(JSON.parse(read('public/manifest.webmanifest').toString()));

  it('is linked from the page', () => {
    expect(read('index.html').toString()).toContain('rel="manifest" href="/manifest.webmanifest"');
  });

  it('offers the required icons', () => {
    const icons = manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`);
    expect(icons).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
  });

  it.each(manifest.icons)('$src is a PNG of $sizes', ({ src, sizes }) => {
    const file = read(path.join('public', src));
    expect(file.subarray(1, 4).toString()).toBe('PNG');
    expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`).toBe(sizes);
  });
});
