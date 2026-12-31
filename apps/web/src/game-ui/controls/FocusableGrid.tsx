import type { ReactNode } from 'react';

import { FocusRegion } from '../navigation/FocusRegion.tsx';

/**
 * Lays out focusable children in equal columns. The focus follows the positions on the screen, so a last
 * row that is not full works too.
 */
export function FocusableGrid({
  label,
  columns,
  className = 'gap-4',
  children,
}: {
  label: string;
  columns: number;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <FocusRegion
      role="group"
      aria-label={label}
      remembersFocus
      className={`grid ${className}`}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {children}
    </FocusRegion>
  );
}
