interface ChoiceProps<T extends string | number> {
  label: string;
  options: readonly T[];
  value: T;
  format?: (option: T) => string;
  onChange: (option: T) => void;
}

/** A labelled selection from a fixed list. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  format = String,
  onChange,
}: ChoiceProps<T>) {
  return (
    <label className="flex items-center justify-between gap-4 border-b py-2 text-sm">
      {label}
      <select
        className="h-8 rounded-lg border bg-background px-2"
        value={value}
        onChange={(event) => {
          const chosen = options[event.target.selectedIndex];
          if (chosen !== undefined) onChange(chosen);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {format(option)}
          </option>
        ))}
      </select>
    </label>
  );
}
