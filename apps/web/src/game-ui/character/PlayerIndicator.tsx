import type { LocalPlayerSlot } from '../../input/index.ts';

/** Each player has a shape as well as a color. */
const MARKS = {
  1: { color: 'fill-player-1', path: 'M8 2a6 6 0 100 12A6 6 0 008 2Z' },
  2: { color: 'fill-player-2', path: 'M2.5 2.5h11v11h-11Z' },
  3: { color: 'fill-player-3', path: 'M8 1.5L15 14H1Z' },
  4: { color: 'fill-player-4', path: 'M8 0.8L15.2 8 8 15.2 0.8 8Z' },
} as const;

/** A human player at the screen: number, color and shape. Not a character. */
export function PlayerIndicator({
  player,
  name,
}: {
  player: LocalPlayerSlot;
  name?: string | undefined;
}) {
  const { color, path } = MARKS[player];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/60 bg-canvas py-0.5 pr-2.5 pl-1.5 type-hud whitespace-nowrap text-ivory">
      <svg viewBox="0 0 16 16" aria-hidden className={`size-4 ${color}`}>
        <path d={path} />
      </svg>
      <abbr title={`Player ${player}`} className="no-underline">
        P{player}
      </abbr>
      {name}
    </span>
  );
}
