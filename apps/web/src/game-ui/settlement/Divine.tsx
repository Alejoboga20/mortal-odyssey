import { share } from '../character/share.ts';
import { Icon } from '../icons/Icon.tsx';

export interface FavorView {
  readonly current: number;
  readonly maximum: number;
  /** From the game's content. Whether one is reached is its answer too. */
  readonly thresholds: readonly {
    readonly value: number;
    readonly benefit: string;
    readonly isReached: boolean;
  }[];
}

/** Favor of one character with one god, and what it gives. */
export function FavorMeter({ current, maximum, thresholds }: FavorView) {
  return (
    <div className="flex flex-col gap-2 type-hud">
      <div
        role="meter"
        aria-label="Favor"
        aria-valuemin={0}
        aria-valuemax={maximum}
        aria-valuenow={current}
        aria-valuetext={`${current} of ${maximum}`}
        className="flex items-center gap-3 text-divine-text"
      >
        <Icon name="divine" />
        <span className="relative h-3 flex-1 rounded-full border border-control-line bg-track">
          <span
            className="block h-full rounded-full bg-divine"
            style={{ width: `${share(current, maximum) * 100}%` }}
          />
          {thresholds.map(({ value }) => (
            <span
              key={value}
              className="absolute -top-1 h-5 w-0.5 bg-content"
              style={{ left: `${share(value, maximum) * 100}%` }}
            />
          ))}
        </span>
        <span className="numeric">
          {current}/{maximum}
        </span>
      </div>
      <ul aria-label="Benefits" className="flex flex-col gap-1 type-secondary">
        {thresholds.map(({ value, benefit, isReached }) => (
          <li
            key={value}
            className={`flex items-center gap-2 ${isReached ? '' : 'text-content-muted'}`}
          >
            <Icon
              name={isReached ? 'check' : 'lock'}
              label={isReached ? 'Reached' : 'Not reached'}
            />
            <span className="numeric">{value}</span>
            {benefit}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface DeityView {
  readonly name: string;
  readonly domain: string;
  /** Such as "Patron of Kallias" or "Temple of the settlement". */
  readonly relation?: string | undefined;
  readonly blessing?: string | undefined;
  readonly favor?: FavorView | undefined;
}

export function DeityCard({ deity }: { deity: DeityView }) {
  const { name, domain, relation, blessing, favor } = deity;
  return (
    <article
      aria-label={name}
      className="flex flex-col gap-3 rounded-panel border border-divine/60 bg-panel p-5"
    >
      <header>
        <h3 className="type-panel text-divine-text">{name}</h3>
        <p className="type-secondary text-content-muted">{domain}</p>
      </header>
      {relation !== undefined && <p className="type-hud">{relation}</p>}
      {blessing !== undefined && (
        <p className="flex items-center gap-2 type-secondary">
          <Icon name="divine" label="Blessing" className="text-divine-text" />
          {blessing}
        </p>
      )}
      {favor && <FavorMeter {...favor} />}
    </article>
  );
}

/** A god's anger: what would follow from an act, or what already did. */
export function WrathWarning({
  deity,
  consequence,
  duration,
}: {
  deity: string;
  consequence: string;
  /** As text. Leave it out while it is not known. */
  duration?: string | undefined;
}) {
  return (
    <div
      role="note"
      className="flex gap-4 rounded-control border-2 border-curse bg-canvas p-4 text-ivory"
      data-surface="dark"
    >
      <Icon name="warning" className="mt-0.5 size-7 text-curse-text" />
      <div>
        <p className="type-control text-curse-text">Wrath of {deity}</p>
        <p className="type-secondary">{consequence}</p>
        {duration !== undefined && <p className="numeric type-secondary">{duration}</p>}
      </div>
    </div>
  );
}
