import {
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentPropsWithoutRef,
} from 'react';

import { RegionContext, ScopeContext } from './contexts.ts';
import { navigation, type CursorMode, type Press, type ScopeOwner } from './navigation-system.ts';
import { useCommand } from './use-navigation.ts';

export interface FocusScopeProps extends Omit<ComponentPropsWithoutRef<'div'>, 'id'> {
  /** Give one to return to the same place when the scope is shown again. */
  id?: string | undefined;
  /** Who may operate it, as the game's state says. Everyone by default. */
  owner?: ScopeOwner | undefined;
  /** An inactive scope is shown, but gets no input, such as an action bar while the board has it. */
  isActive?: boolean | undefined;
  /** Shuts off every scope behind it. Use `Modal` for windows. */
  isModal?: boolean | undefined;
  /** `each` gives every owner a focus of their own, for choices at the same time. */
  cursors?: CursorMode | undefined;
  /** Id of the element with the focus at first. */
  initialFocus?: string | undefined;
  onCancel?: ((press: Press) => void) | undefined;
}

/** A part of the interface with its own focus and owner. Regions divide it further. */
export function FocusScope({
  id: givenId,
  owner = 'anyone',
  isActive = true,
  isModal = false,
  cursors = 'shared',
  initialFocus,
  onCancel,
  children,
  ...elementProps
}: FocusScopeProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const parent = useContext(ScopeContext);
  const parentPath = parent?.path.join(' ');
  const scope = useMemo(
    () => ({ id, path: [...(parentPath?.split(' ') ?? []), id] }),
    [id, parentPath],
  );
  const element = useRef<HTMLDivElement>(null);

  const options = { owner, isActive, cursors, initialFocus };
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
    navigation.configureScope(id, options);
  });
  useLayoutEffect(() => {
    if (!element.current) return;
    const identity = {
      ...scope,
      isModal,
      remembersFocus: givenId !== undefined && !isModal,
      element: element.current,
    };
    return navigation.addScope(identity, latest.current);
  }, [scope, isModal, givenId]);

  return (
    <ScopeContext value={scope}>
      <RegionContext value={null}>
        <div {...elementProps} ref={element}>
          {onCancel && <CancelCommand onCancel={onCancel} />}
          {children}
        </div>
      </RegionContext>
    </ScopeContext>
  );
}

/** Inside the scope, because commands belong to the scope around them. */
function CancelCommand({ onCancel }: { onCancel: (press: Press) => void }) {
  useCommand('cancel', onCancel);
  return null;
}
