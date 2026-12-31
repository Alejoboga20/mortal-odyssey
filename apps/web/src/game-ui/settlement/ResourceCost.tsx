import { Icon } from '../icons/Icon.tsx';

export interface CostView {
  readonly id: string;
  readonly name: string;
  readonly icon?: string | undefined;
  readonly required: number;
  /** Where the game says that it may be taken from. */
  readonly available: number;
  /** The game's answer, because more than the amount can matter. */
  readonly isMet: boolean;
}

export function ResourceCost({ costs }: { costs: readonly CostView[] }) {
  return (
    <ul aria-label="Costs" className="flex flex-wrap gap-x-6 gap-y-2">
      {costs.map(({ id, name, icon, required, available, isMet }) => (
        <li
          key={id}
          className={`flex items-center gap-2 type-hud ${isMet ? 'text-content' : 'text-danger-text'}`}
        >
          {icon !== undefined && <img src={icon} alt="" className="size-8 object-contain" />}
          {name}
          <span className="numeric">
            {available}/{required}
          </span>
          <Icon
            name={isMet ? 'check' : 'cross'}
            label={isMet ? 'Enough' : 'Not enough'}
            className={isMet ? 'text-success-text' : ''}
          />
        </li>
      ))}
    </ul>
  );
}
