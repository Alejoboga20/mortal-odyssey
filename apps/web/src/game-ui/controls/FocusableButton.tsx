import { useId, type ReactNode } from 'react';

import { Icon, type IconName } from '../icons/Icon.tsx';
import type { UiCommand } from '../navigation/commands.ts';
import type { Neighbors, Press } from '../navigation/navigation-system.ts';
import { useFocusable } from '../navigation/use-focusable.ts';
import { FocusMarks } from './FocusMarks.tsx';

export interface FocusableButtonProps {
  id?: string | undefined;
  children: ReactNode;
  icon?: IconName | undefined;
  /** `destructive` adds a warning sign. Combine it with a `ConfirmationDialog`. */
  variant?: 'default' | 'primary' | 'destructive' | undefined;
  /** For a button that stays chosen. Shows a mark. Leave it out for all others. */
  isSelected?: boolean | undefined;
  /** Not part of the navigation at all. Prefer `unavailable`, which says why. */
  isDisabled?: boolean | undefined;
  /** Why it cannot be pressed now, as the game says. It can still have the focus. */
  unavailable?: string | undefined;
  /** The last press is still being dealt with, so another one does nothing. */
  isPending?: boolean | undefined;
  neighbors?: Neighbors | undefined;
  commands?: Partial<Record<UiCommand, (press: Press) => void>> | undefined;
  onPress: (press: Press) => void;
  className?: string | undefined;
}

const VARIANTS = {
  default: 'border-control-line bg-control text-content',
  primary: 'border-gold bg-control text-accent-text',
  destructive: 'border-danger bg-control text-danger-text',
} as const;

export function FocusableButton({
  children,
  icon,
  variant = 'default',
  isSelected,
  isDisabled = false,
  unavailable,
  isPending = false,
  className = '',
  ...options
}: FocusableButtonProps) {
  const reasonId = useId();
  const isBlocked = unavailable !== undefined || isPending;
  const { ref, props, focusedBy } = useFocusable<HTMLButtonElement>({
    ...options,
    isDisabled,
    isBlocked,
  });
  const isOff = isDisabled || unavailable !== undefined;
  const shownIcon: IconName | undefined =
    unavailable !== undefined ? 'lock' : variant === 'destructive' ? 'warning' : icon;
  return (
    <button
      ref={ref}
      {...props}
      type="button"
      disabled={isDisabled}
      aria-disabled={isBlocked || undefined}
      aria-pressed={isSelected}
      aria-busy={isPending || undefined}
      aria-describedby={unavailable === undefined ? undefined : reasonId}
      className={`focus-frame relative flex min-h-14 flex-col justify-center rounded-control border-2 px-6 py-2 text-left ${
        isOff ? 'border-dashed border-control-line text-disabled-text' : VARIANTS[variant]
      } ${className}`}
    >
      <FocusMarks players={focusedBy} />
      <span className="flex items-center gap-3 type-control">
        {isPending ? (
          <Icon name="wait" className="turning" />
        ) : (
          shownIcon && <Icon name={shownIcon} />
        )}
        {children}
        {isPending && <span className="type-secondary">Working…</span>}
        {isSelected && <SelectedMark />}
      </span>
      {unavailable !== undefined && (
        <span id={reasonId} className="type-secondary">
          {unavailable}
        </span>
      )}
    </button>
  );
}

/** Being chosen, which is something else than having the focus: a filled mark, not an outline. */
export function SelectedMark({ className = 'ml-auto' }: { className?: string | undefined }) {
  return (
    <span
      data-selected-mark
      className={`z-10 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-canvas ${className}`}
    >
      <Icon name="check" className="size-4" />
    </span>
  );
}
