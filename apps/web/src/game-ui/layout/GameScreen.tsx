import { useState, type ReactNode } from 'react';

import { HintBar, type Hint } from '../hints/HintBar.tsx';
import { FocusScope } from '../navigation/FocusScope.tsx';
import type { Press, ScopeOwner } from '../navigation/navigation-system.ts';
import { OverlayHostContext } from './overlay-host.ts';

export interface GameScreenProps {
  /** Identifies the screen. The focus returns to where it was when the screen is shown again. */
  id: string;
  header?: ReactNode;
  /** What the controls do, at the bottom. */
  hints?: readonly Hint[] | undefined;
  owner?: ScopeOwner | undefined;
  /** Turn it off while the game behind a transparent screen has the input. */
  isActive?: boolean | undefined;
  initialFocus?: string | undefined;
  onCancel?: ((press: Press) => void) | undefined;
  /** Shows the rendering surface behind it, as a HUD does. */
  isTransparent?: boolean | undefined;
  children: ReactNode;
}

/**
 * The frame of every screen of the game, inside the application shell: theme, focus, margins, hints and
 * the place for windows. The content scrolls when it does not fit, so nothing essential is cut off.
 */
export function GameScreen({
  id,
  header,
  hints = [],
  owner,
  isActive,
  initialFocus,
  onCancel,
  isTransparent = false,
  children,
}: GameScreenProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <div
      data-game-ui
      data-surface="dark"
      className={`absolute inset-0 type-body text-content ${isTransparent ? 'pointer-events-none!' : 'bg-canvas'}`}
    >
      <OverlayHostContext value={host}>
        <FocusScope
          id={id}
          owner={owner}
          isActive={isActive}
          initialFocus={initialFocus}
          onCancel={onCancel}
          className="flex size-full flex-col"
        >
          {header}
          <main className="relative min-h-0 flex-1">{children}</main>
          {hints.length > 0 && (
            <footer className="border-t border-line bg-panel px-(--screen-margin) py-3 *:pointer-events-auto">
              <HintBar hints={hints} owner={owner} />
            </footer>
          )}
        </FocusScope>
      </OverlayHostContext>
      <div ref={setHost} />
    </div>
  );
}
