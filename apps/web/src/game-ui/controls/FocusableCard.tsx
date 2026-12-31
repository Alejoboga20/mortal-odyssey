import { useId, type ReactNode } from 'react';

import { Icon } from '../icons/Icon.tsx';
import type { UiCommand } from '../navigation/commands.ts';
import type { Neighbors, Press } from '../navigation/navigation-system.ts';
import { useFocusable } from '../navigation/use-focusable.ts';
import { SelectedMark } from './FocusableButton.tsx';
import { FocusMarks } from './FocusMarks.tsx';

export interface FocusableCardProps {
  id?: string | undefined;
  /** What screen readers call it. The content describes it. */
  label: string;
  isSelected?: boolean | undefined;
  isDisabled?: boolean | undefined;
  /** Why it cannot be chosen now, as the game says. Shown below the content. */
  unavailable?: string | undefined;
  neighbors?: Neighbors | undefined;
  commands?: Partial<Record<UiCommand, (press: Press) => void>> | undefined;
  /** Without it, the card is there to be read. */
  onPress?: ((press: Press) => void) | undefined;
  className?: string | undefined;
  children: ReactNode;
}

/** A larger thing to choose or inspect, with any content that cannot be pressed itself. */
export function FocusableCard({
  label,
  isSelected,
  unavailable,
  className = '',
  children,
  ...options
}: FocusableCardProps) {
  const contentId = useId();
  const { ref, props, focusedBy } = useFocusable<HTMLDivElement>({
    ...options,
    isBlocked: unavailable !== undefined,
  });
  return (
    <div
      ref={ref}
      {...props}
      role={options.onPress ? 'button' : 'group'}
      aria-label={label}
      aria-describedby={contentId}
      aria-pressed={options.onPress && isSelected}
      aria-disabled={unavailable !== undefined || options.isDisabled || undefined}
      className={`focus-frame relative flex flex-col gap-3 rounded-panel border-2 bg-control p-5 text-content ${
        unavailable === undefined ? 'border-control-line' : 'border-dashed border-control-line'
      } ${className}`}
    >
      <FocusMarks players={focusedBy} />
      {isSelected && <SelectedMark className="absolute top-3 right-3" />}
      <div id={contentId} className="flex flex-1 flex-col gap-3">
        {children}
        {unavailable !== undefined && (
          <p className="mt-auto flex items-center gap-2 type-secondary text-disabled-text">
            <Icon name="lock" />
            {unavailable}
          </p>
        )}
      </div>
    </div>
  );
}
