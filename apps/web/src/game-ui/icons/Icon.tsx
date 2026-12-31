/** Original line drawings on a grid of 16. They repeat in shape what a color says. */
const PATHS = {
  check: 'M3 8.5l3.5 3.5L13 4.5',
  cross: 'M4 4l8 8M12 4l-8 8',
  warning: 'M8 2L14.5 13.5H1.5ZM8 6v4M8 11.7v.3',
  lock: 'M4 7.5h8v6H4ZM5.5 7.5V5a2.5 2.5 0 015 0v2.5',
  wait: 'M4 2.5h8M4 13.5h8M5 2.5c0 3 6 8 6 11M11 2.5c0 3-6 8-6 11',
  health: 'M8 13.5C3 10 2 7.5 2 5.5A3 3 0 018 4.5 3 3 0 0114 5.5C14 7.5 13 10 8 13.5Z',
  movement: 'M3 3l5 5-5 5M8 3l5 5-5 5',
  action: 'M9 1.5L3.5 9H8l-1 5.5L12.5 7H8Z',
  divine: 'M8 1.5L9.7 6.3 14.5 8 9.7 9.7 8 14.5 6.3 9.7 1.5 8 6.3 6.3Z',
  curse: 'M8 2a5 5 0 00-3 9v2.5h6V11a5 5 0 00-3-9ZM6 7v.5M10 7v.5M8 11v2.5',
  up: 'M8 3v10M4 7l4-4 4 4',
  down: 'M8 13V3M4 9l4 4 4-4',
  equal: 'M4 6h8M4 10h8',
  main: 'M4 14V2.5h8L9.5 5.5 12 8.5H4',
  side: 'M2.5 4L6 2.5 10 4l3.5-1.5V12L10 13.5 6 12l-3.5 1.5Z',
  info: 'M8 7v5M8 4v.3M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13Z',
  equipped: 'M8 1.8L13 3.5V8c0 3-2.5 5-5 6.2C5.5 13 3 11 3 8V3.5Z',
} as const;
export type IconName = keyof typeof PATHS;

/** Without a label it is decoration, next to a text that says the same. */
export function Icon({
  name,
  label,
  className = '',
}: {
  name: IconName;
  label?: string | undefined;
  className?: string | undefined;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`inline-block size-[1.1em] shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
