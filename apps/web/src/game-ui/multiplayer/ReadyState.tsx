import { PlayerIndicator } from '../character/PlayerIndicator.tsx';
import { Icon } from '../icons/Icon.tsx';
import type { LocalPlayerSlot } from '../../input/index.ts';

export interface ReadyPlayer {
  readonly player: LocalPlayerSlot;
  readonly name: string;
  readonly isReady: boolean;
  /** Something the others should know, such as "Controller disconnected". */
  readonly note?: string | undefined;
}

export function ReadyState({ players }: { players: readonly ReadyPlayer[] }) {
  return (
    <ul aria-label="Players" className="flex flex-col gap-2">
      {players.map(({ player, name, isReady, note }) => (
        <li key={player} className="flex items-center justify-between gap-6">
          <PlayerIndicator player={player} name={name} />
          <span
            className={`flex items-center gap-2 type-hud ${isReady ? 'text-success-text' : 'text-content-muted'}`}
          >
            <Icon name={isReady ? 'check' : 'wait'} />
            {isReady ? 'Ready' : 'Not ready'}
            {note !== undefined && <span className="text-danger-text">· {note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
