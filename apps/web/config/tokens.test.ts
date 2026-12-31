import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(path.join(import.meta.dirname, file), 'utf8');
const css = read('../src/styles/tokens.css');

/** The custom properties of the first block that starts with a selector. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const content = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries(
    [...content.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  ) as Record<string, string>;
}
const palette = block('@theme static');
const surfaces = {
  dark: { ...palette, ...block("[data-surface='dark']") },
  paper: { ...palette, ...block("[data-surface='paper']") },
};

function resolve(tokens: Record<string, string>, name: string): string {
  const value = tokens[name];
  if (value === undefined) throw new Error(`No token ${name}`);
  const reference = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return reference === undefined ? value : resolve(tokens, reference);
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const [red = 0, green = 0, blue = 0] = channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG 2.2 contrast ratio. */
function contrast(tokens: Record<string, string>, first: string, second: string): number {
  const values = [first, second].map((name) => luminance(resolve(tokens, name)));
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

const TEXT = [
  '--ui-content',
  '--ui-content-muted',
  '--ui-accent-text',
  '--ui-health-text',
  '--ui-movement-text',
  '--ui-action-text',
  '--ui-success-text',
  '--ui-divine-text',
  '--ui-curse-text',
  '--ui-danger-text',
  '--ui-disabled-text',
];
const BACKGROUNDS = {
  dark: ['--color-canvas', '--color-panel', '--color-elevated', '--ui-control-focus'],
  paper: ['--color-paper', '--color-paper-inset', '--ui-control-focus'],
};

describe.each(['dark', 'paper'] as const)('contrast on %s', (surface) => {
  const tokens = surfaces[surface];
  const pairs = BACKGROUNDS[surface].flatMap((background) =>
    TEXT.map((text) => [text, background] as const),
  );
  it.each(pairs)('%s can be read on %s', (text, background) => {
    expect(contrast(tokens, text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('shows the edges of controls', () => {
    for (const background of BACKGROUNDS[surface].slice(0, 2)) {
      expect(contrast(tokens, '--ui-control-line', background)).toBeGreaterThanOrEqual(3);
    }
  });

  it('shows the focus outline against its inner line', () => {
    expect(contrast(tokens, '--color-gold', '--ui-focus-gap')).toBeGreaterThanOrEqual(3);
  });
});

it('keeps the approved palette of the UI/UX Design Document', () => {
  const document = read('../../../docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md').toLowerCase();
  const names = ['canvas', 'panel', 'elevated', 'line', 'ivory', 'bronze', 'gold', 'health'];
  names.push('movement', 'action', 'success', 'divine', 'curse', 'danger', 'disabled', 'paper');
  for (const name of [...names, 'ink', 'ornament']) {
    expect(document, name).toContain(palette[`--color-${name}`]);
  }
});
