import type { ReactNode } from 'react';

import { useFocusable } from '../navigation/use-focusable.ts';

/** How much of the visible height one press scrolls. */
const STEP = 0.4;

/** The padding leaves room for the focus outline, which scrolling would cut off. */
const SCROLL = 'overflow-auto overscroll-none p-2';

/** Content of a screen that may be longer than the screen. Follows the focus. */
export function ScrollRegion({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`${SCROLL} ${className}`}>{children}</div>;
}

/**
 * Text that is longer than its space and has nothing to press. It takes the focus itself: up and down
 * scroll, and leave it at its ends.
 */
export function ScrollableText({
  id,
  label,
  children,
  className = '',
}: {
  id?: string | undefined;
  label: string;
  children: ReactNode;
  className?: string | undefined;
}) {
  const { ref, props } = useFocusable<HTMLDivElement>({
    id,
    onNavigate(direction, element) {
      if (direction === 'left' || direction === 'right') return false;
      const before = element.scrollTop;
      element.scrollTop += (direction === 'down' ? STEP : -STEP) * element.clientHeight;
      return element.scrollTop !== before;
    },
  });
  return (
    <div
      ref={ref}
      {...props}
      role="region"
      aria-label={label}
      className={`focus-frame rounded-control ${SCROLL} ${className}`}
    >
      {children}
    </div>
  );
}
