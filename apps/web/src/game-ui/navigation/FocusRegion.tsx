import { useId, useLayoutEffect, type ComponentPropsWithoutRef } from 'react';

import { RegionContext } from './contexts.ts';
import { navigation } from './navigation-system.ts';

interface Props extends ComponentPropsWithoutRef<'div'> {
  /** Id of the element that gets the focus when it enters, such as the selected tab. */
  enterAt?: string | undefined;
  /** Returns to the element that had the focus last. */
  remembersFocus?: boolean | undefined;
}

/**
 * Elements that belong together, such as a list or a row of tabs. A direction stays among them while there
 * is one ahead, even if something outside is closer.
 */
export function FocusRegion({ enterAt, remembersFocus = false, children, ...props }: Props) {
  const id = useId();
  useLayoutEffect(
    () => navigation.setRegion(id, { enterAt, remembersFocus }),
    [id, enterAt, remembersFocus],
  );
  return (
    <RegionContext value={id}>
      <div {...props}>{children}</div>
    </RegionContext>
  );
}
