import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { FocusScope } from '../navigation/FocusScope.tsx';
import type { CursorMode, Press, ScopeOwner } from '../navigation/navigation-system.ts';
import { useOverlayHost } from './overlay-host.ts';

export interface ModalProps {
  title: string;
  owner?: ScopeOwner | undefined;
  cursors?: CursorMode | undefined;
  /** Id of the element with the focus at first. For something that cannot be undone, a safe one. */
  initialFocus?: string | undefined;
  /** What cancelling does. Without it, the window can only be left through its buttons. */
  onCancel?: ((press: Press) => void) | undefined;
  /** `alert` for a question that interrupts. */
  role?: 'dialog' | 'alertdialog' | undefined;
  surface?: 'dark' | 'paper' | undefined;
  /** Stays below the content, however long that is. */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * A window that must be dealt with first. Render it to open it. Everything behind it, the game included,
 * gets no input until it is gone, and then the focus returns to where it was.
 */
export function Modal({
  title,
  owner,
  cursors,
  initialFocus,
  onCancel,
  role = 'dialog',
  surface = 'dark',
  footer,
  children,
}: ModalProps) {
  const titleId = useId();
  const host = useOverlayHost();
  if (!host) return null;
  return createPortal(
    <FocusScope
      isModal
      owner={owner}
      cursors={cursors}
      initialFocus={initialFocus}
      onCancel={onCancel}
      className="pointer-events-auto absolute inset-0 z-(--layer-modal) flex items-center justify-center bg-black/60 p-6"
    >
      <div
        role={role}
        aria-modal
        aria-labelledby={titleId}
        data-surface={surface}
        className={`flex max-h-full w-full max-w-[52rem] appear flex-col rounded-panel border text-content shadow-modal ${
          surface === 'paper' ? 'border-ornament bg-paper' : 'border-bronze bg-panel'
        }`}
      >
        <h2 id={titleId} className="px-8 pt-7 pb-3 type-panel">
          {title}
        </h2>
        <div className="flex min-h-0 flex-col gap-5 overflow-auto overscroll-none px-8 py-3">
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-5 px-8 pt-4 pb-7 empty:hidden">{footer}</div>
      </div>
    </FocusScope>,
    host,
  );
}
