import type { Glyph } from './hint-controls.ts';

const ARROWS: Record<string, string> = {
  '↑': 'M8 13V3M4 7l4-4 4 4',
  '↓': 'M8 3v10M4 9l4 4 4-4',
  '←': 'M13 8H3M7 4L3 8l4 4',
  '→': 'M3 8h10M9 4l4 4-4 4',
  // The two buttons in the middle of an Xbox controller carry drawings, not words.
  View: 'M2.5 2.5h7v7h-7ZM12 6.5h1.5v7h-7V12',
  Menu: 'M2.5 4h11M2.5 8h11M2.5 12h11',
};

const FRAMES = {
  face: 'size-[1.9em] rounded-full',
  shoulder: 'h-[1.7em] min-w-[2.4em] rounded-[0.35em] rounded-t-[0.8em] px-[0.4em]',
  system: 'h-[1.7em] min-w-[2.2em] rounded-full px-[0.5em]',
  key: 'h-[1.8em] min-w-[1.8em] rounded-[0.35em] border-b-[0.2em] px-[0.45em]',
  dpad: 'size-[1.9em]',
  stick: 'size-[1.9em] rounded-full',
} as const;

/** An original, simple drawing of a control. No trademarks or colors of a manufacturer. */
export function ControlGlyph({ glyph }: { glyph: Glyph }) {
  const { shape, label, name } = glyph;
  if (shape === 'dpad') {
    return (
      <svg viewBox="0 0 16 16" role="img" aria-label={name} className="size-[1.9em] shrink-0">
        <path
          d="M6 1.5h4V6h4.5v4H10v4.5H6V10H1.5V6H6Z"
          className="fill-canvas stroke-ivory"
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  const drawing = ARROWS[label];
  return (
    <span
      role="img"
      aria-label={name}
      className={`inline-flex shrink-0 items-center justify-center border border-ivory bg-canvas text-[0.85em] leading-none font-semibold text-ivory ${FRAMES[shape]} ${
        shape === 'stick' ? 'ring-2 ring-ivory/40 ring-inset' : ''
      }`}
    >
      {drawing ? (
        <svg viewBox="0 0 16 16" aria-hidden className="size-[1em]">
          <path d={drawing} fill="none" stroke="currentColor" strokeWidth={1.8} />
        </svg>
      ) : (
        label
      )}
    </span>
  );
}
