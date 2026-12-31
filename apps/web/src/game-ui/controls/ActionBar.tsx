import type { IconName } from '../icons/Icon.tsx';
import { FocusRegion } from '../navigation/FocusRegion.tsx';
import type { Press } from '../navigation/navigation-system.ts';
import { FocusableButton } from './FocusableButton.tsx';

/** Something that can be done now. The game says what there is, what it costs and why not. */
export interface BarAction {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName | undefined;
  /** As text, such as "1 AP". */
  readonly cost?: string | undefined;
  readonly unavailable?: string | undefined;
  readonly isSelected?: boolean | undefined;
}

export function ActionBar({
  label,
  actions,
  onAction,
}: {
  label: string;
  actions: readonly BarAction[];
  onAction: (id: string, press: Press) => void;
}) {
  return (
    <FocusRegion
      role="toolbar"
      aria-label={label}
      remembersFocus
      className="flex flex-wrap items-stretch gap-3"
    >
      {actions.map(({ id, label: name, icon, cost, unavailable, isSelected }) => (
        <FocusableButton
          key={id}
          id={id}
          icon={icon}
          unavailable={unavailable}
          isSelected={isSelected}
          onPress={(press) => {
            onAction(id, press);
          }}
        >
          {name}
          {cost !== undefined && <span className="numeric type-hud text-action-text">{cost}</span>}
        </FocusableButton>
      ))}
    </FocusRegion>
  );
}
