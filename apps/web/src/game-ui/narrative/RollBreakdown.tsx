import type { RollPhase } from './roll-presentation.ts';

/** A result of the game's dice, ready to be shown. Nothing here is computed or thrown again. */
export interface RollView {
  /** Such as "D20". */
  readonly die: string;
  readonly natural: number;
  readonly modifiers: readonly { readonly label: string; readonly value: number }[];
  readonly total: number;
  /** What the total is compared with, such as a difficulty or a defense. */
  readonly target?: { readonly label: string; readonly value: number } | undefined;
}

const signed = (value: number) => (value < 0 ? `−${Math.abs(value)}` : `+${value}`);

export function RollBreakdown({
  roll,
  phase = 'completed',
}: {
  roll: RollView;
  phase?: RollPhase;
}) {
  const isShown = phase === 'revealed' || phase === 'completed';
  const isComplete = phase === 'completed';
  return (
    <div aria-label="Roll" role="group" data-phase={phase} className="flex items-center gap-8">
      <div className="relative flex size-28 shrink-0 items-center justify-center">
        <svg
          viewBox="0 0 100 100"
          aria-hidden
          className={`absolute inset-0 ${phase === 'rolling' ? 'turning' : ''}`}
        >
          <path
            d="M50 3L91 26.5V73.5L50 97 9 73.5V26.5Z"
            className="fill-elevated stroke-gold"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
          <path
            d="M50 24L76 68H24ZM50 3V24M91 26.5L76 68M91 73.5L76 68M50 97L76 68M50 97L24 68M9 73.5L24 68M9 26.5L24 68M9 26.5L50 24M91 26.5L50 24"
            className="fill-none stroke-gold/35"
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
        </svg>
        <span className="relative numeric type-panel text-ivory">
          {isShown ? roll.natural : roll.die}
        </span>
      </div>
      <dl
        aria-live="polite"
        aria-busy={phase === 'rolling'}
        className="grid min-h-28 grid-cols-[auto_auto] content-center gap-x-8 gap-y-1 type-hud"
      >
        {phase === 'rolling' && <dt className="text-content-muted">Rolling…</dt>}
        {phase === 'ready' && <dt className="text-content-muted">Ready to roll</dt>}
        {isShown && <Row label={`Natural ${roll.die}`} value={String(roll.natural)} />}
        {isComplete && (
          <>
            {roll.modifiers.map(({ label, value }) => (
              <Row key={label} label={label} value={signed(value)} />
            ))}
            <Row label="Total" value={String(roll.total)} isStrong />
            {roll.target && <Row label={roll.target.label} value={String(roll.target.value)} />}
          </>
        )}
      </dl>
    </div>
  );
}

function Row({
  label,
  value,
  isStrong = false,
}: {
  label: string;
  value: string;
  isStrong?: boolean;
}) {
  return (
    <>
      <dt className={isStrong ? 'border-t border-surface-line' : 'text-content-muted'}>{label}</dt>
      <dd
        className={`numeric text-right ${isStrong ? 'border-t border-surface-line text-accent-text' : ''}`}
      >
        {value}
      </dd>
    </>
  );
}
