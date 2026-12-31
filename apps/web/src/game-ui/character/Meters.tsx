import { Icon, type IconName } from '../icons/Icon.tsx';
import { share } from './share.ts';

export interface QuantityProps {
  current: number;
  maximum: number;
  /** Shows the name next to the numbers. Screen readers get it anyway. */
  showLabel?: boolean | undefined;
}

export function HealthBar({ current, maximum, showLabel = false }: QuantityProps) {
  return (
    <div
      role="meter"
      aria-label="Health"
      aria-valuemin={0}
      aria-valuemax={maximum}
      aria-valuenow={current}
      aria-valuetext={`${current} of ${maximum}`}
      className="flex items-center gap-2 type-hud"
    >
      <Icon name="health" className="text-health-text" />
      {showLabel && <span>Health</span>}
      <span className="h-3 min-w-16 flex-1 overflow-hidden rounded-full border border-control-line bg-track">
        <span
          className="block h-full origin-left bg-health transition-transform duration-(--duration-normal)"
          style={{ transform: `scaleX(${share(current, maximum)})` }}
        />
      </span>
      <span className="numeric">
        {current}/{maximum}
      </span>
    </div>
  );
}

/** More than this many do not fit as single marks. */
const MOST_PIPS = 8;

function Points({
  name,
  unit,
  icon,
  color,
  current,
  maximum,
  showLabel = false,
}: QuantityProps & { name: string; unit: string; icon: IconName; color: string }) {
  return (
    <div
      role="meter"
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={maximum}
      aria-valuenow={current}
      aria-valuetext={`${current} of ${maximum}`}
      className={`flex items-center gap-2 type-hud ${color}`}
    >
      <Icon name={icon} />
      {showLabel && <span>{name}</span>}
      {maximum <= MOST_PIPS && (
        <span aria-hidden className="flex gap-1">
          {Array.from({ length: maximum }, (_, index) => (
            <span
              key={index}
              className={`size-3 rotate-45 border border-current ${index < current ? 'bg-current' : ''}`}
            />
          ))}
        </span>
      )}
      <span className="numeric">
        {current}/{maximum} {unit}
      </span>
    </div>
  );
}

export const MovementPoints = (props: QuantityProps) => (
  <Points {...props} name="Movement points" unit="MP" icon="movement" color="text-movement-text" />
);

export const ActionPoints = (props: QuantityProps) => (
  <Points {...props} name="Action points" unit="AP" icon="action" color="text-action-text" />
);
