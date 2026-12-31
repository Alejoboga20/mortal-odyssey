import type { ReactNode } from 'react';

const AREAS = {
  topLeft: 'top-0 left-0 items-start',
  // Below the shell's full-screen button.
  topRight: 'top-10 right-0 items-end',
  bottomLeft: 'bottom-0 left-0 items-start',
  bottom: 'bottom-0 left-1/2 -translate-x-1/2 items-center',
  bottomRight: 'right-0 bottom-0 items-end',
} as const;

/**
 * Places the parts of a HUD at the edges, so that the board stays visible. The space between them lets the
 * pointer through. Use it in a transparent `GameScreen`.
 */
export function HudLayout(regions: Partial<Record<keyof typeof AREAS, ReactNode>>) {
  return (
    <div className="pointer-events-none absolute inset-0 z-(--layer-hud) m-6">
      {(Object.keys(AREAS) as (keyof typeof AREAS)[]).map(
        (area) =>
          regions[area] !== undefined && (
            <div
              key={area}
              className={`absolute flex max-w-[45%] flex-col gap-3 *:pointer-events-auto ${AREAS[area]}`}
            >
              {regions[area]}
            </div>
          ),
      )}
    </div>
  );
}
