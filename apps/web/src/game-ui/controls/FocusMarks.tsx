import type { LocalPlayerSlot } from '../../input/index.ts';
import { PlayerIndicator } from '../character/PlayerIndicator.tsx';

/** Whose focus is on an element, where every player has one. Its parent must be positioned. */
export function FocusMarks({ players }: { players: readonly LocalPlayerSlot[] }) {
  if (players.length === 0) return null;
  return (
    <span className="absolute -top-4 left-3 z-10 flex gap-1">
      {players.map((player) => (
        <PlayerIndicator key={player} player={player} />
      ))}
    </span>
  );
}
