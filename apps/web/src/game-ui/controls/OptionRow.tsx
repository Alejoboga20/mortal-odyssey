import { Icon } from '../icons/Icon.tsx';
import { useFocusable } from '../navigation/use-focusable.ts';

export interface OptionRowProps<T extends string | number> {
  id?: string | undefined;
  label: string;
  options: readonly T[];
  value: T;
  format?: ((option: T) => string) | undefined;
  onChange: (option: T) => void;
}

/** A setting with a few values: left and right change it, and pressing it goes to the next one. */
export function OptionRow<T extends string | number>({
  id,
  label,
  options,
  value,
  format = String,
  onChange,
}: OptionRowProps<T>) {
  const index = options.indexOf(value);
  const change = (step: number) => {
    const next = options[index + step];
    if (next !== undefined) onChange(next);
  };
  const { ref, props } = useFocusable<HTMLDivElement>({
    id,
    onNavigate(direction) {
      if (direction === 'up' || direction === 'down') return false;
      change(direction === 'left' ? -1 : 1);
      return true;
    },
    onPress: () => {
      const next = options[(index + 1) % options.length];
      if (next !== undefined) onChange(next);
    },
  });
  return (
    <div
      ref={ref}
      {...props}
      role="spinbutton"
      aria-label={label}
      aria-valuenow={index + 1}
      aria-valuemin={1}
      aria-valuemax={options.length}
      aria-valuetext={format(value)}
      className="focus-frame flex min-h-14 items-center justify-between gap-6 rounded-control border-2 border-control-line bg-control px-6 py-2 type-control"
    >
      {label}
      <span className="flex items-center gap-2">
        <span aria-hidden className={index <= 0 ? 'invisible' : ''}>
          <Icon name="up" className="-rotate-90" />
        </span>
        <span className="numeric min-w-28 text-center text-accent-text">{format(value)}</span>
        <span aria-hidden className={index >= options.length - 1 ? 'invisible' : ''}>
          <Icon name="up" className="rotate-90" />
        </span>
      </span>
    </div>
  );
}
