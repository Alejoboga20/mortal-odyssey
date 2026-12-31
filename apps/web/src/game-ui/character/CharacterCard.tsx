import type { LocalPlayerSlot } from '../../input/index.ts';
import { ActionPoints, HealthBar, MovementPoints } from './Meters.tsx';
import { PlayerIndicator } from './PlayerIndicator.tsx';
import { StatusIndicator, type StatusView } from './StatusIndicator.tsx';

interface Quantity {
  readonly current: number;
  readonly maximum: number;
}

/** What is shown of a character. Every value comes from the game, ready to be displayed. */
export interface CharacterView {
  readonly id: string;
  readonly name: string;
  readonly profession: string;
  /** The human player who controls the character. */
  readonly owner: LocalPlayerSlot;
  readonly portrait?: string | undefined;
  readonly health: Quantity;
  readonly movement?: Quantity | undefined;
  readonly actions?: Quantity | undefined;
  readonly statuses?: readonly StatusView[] | undefined;
}

export function CharacterCard({
  character,
  isActive = false,
}: {
  character: CharacterView;
  /** Whether it is this character's turn. */
  isActive?: boolean | undefined;
}) {
  const { name, profession, owner, health, movement, actions, statuses = [] } = character;
  return (
    <article
      aria-label={name}
      aria-current={isActive || undefined}
      className={`flex flex-col gap-3 rounded-panel border-2 bg-panel p-4 ${
        isActive ? 'border-gold' : 'border-line'
      }`}
    >
      <div className="flex items-center gap-4">
        <Portrait character={character} className="size-20" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate type-panel">{name}</h3>
          <p className="type-secondary text-content-muted">{profession}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <PlayerIndicator player={owner} />
          {isActive && <span className="type-secondary text-accent-text">In turn</span>}
        </div>
      </div>
      <HealthBar {...health} />
      {(movement ?? actions) && (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {movement && <MovementPoints {...movement} />}
          {actions && <ActionPoints {...actions} />}
        </div>
      )}
      {statuses.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {statuses.map(({ id, ...status }) => (
            <li key={id}>
              <StatusIndicator {...status} />
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** An initial stands in for a portrait that does not exist yet. */
export function Portrait({
  character: { name, portrait },
  className,
}: {
  character: Pick<CharacterView, 'name' | 'portrait'>;
  className: string;
}) {
  const frame = `shrink-0 rounded-control border border-bronze bg-elevated ${className}`;
  return portrait === undefined ? (
    <span
      aria-hidden
      className={`flex items-center justify-center type-panel text-bronze ${frame}`}
    >
      {name.charAt(0)}
    </span>
  ) : (
    <img src={portrait} alt="" className={`object-cover ${frame}`} />
  );
}
