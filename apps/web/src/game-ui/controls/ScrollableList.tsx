import { Children, type ReactNode } from 'react';

import { ScrollRegion } from '../layout/ScrollRegion.tsx';
import { FocusRegion } from '../navigation/FocusRegion.tsx';

/** Focusable children below each other. The list scrolls to the one with the focus. */
export function ScrollableList({
  label,
  empty,
  className = '',
  children,
}: {
  label: string;
  /** What it says without any children. */
  empty?: string | undefined;
  /** Give it a height, such as `max-h-80`. */
  className?: string | undefined;
  children: ReactNode;
}) {
  const items = Children.toArray(children);
  return (
    <ScrollRegion className={className}>
      <FocusRegion role="list" aria-label={label} remembersFocus className="flex flex-col gap-3">
        {items.map((item, index) => (
          <div role="listitem" key={typeof item === 'object' && 'key' in item ? item.key : index}>
            {item}
          </div>
        ))}
      </FocusRegion>
      {items.length === 0 && empty !== undefined && (
        <p className="type-body text-content-muted">{empty}</p>
      )}
    </ScrollRegion>
  );
}
