import { useEffect, type ReactNode } from 'react';

import { ErrorBoundary } from '../../components/ErrorBoundary.tsx';
import { displaySystem, useDisplayPreferences } from '../../display/index.ts';
import { useGameUi } from '../../game-ui/use-game-ui.ts';
import { useInputSystem } from '../../hooks/use-input.ts';
import { startPwa } from '../../pwa/index.ts';
import { ApplicationOverlay } from './ApplicationOverlay.tsx';
import { useFullscreenActions } from './use-fullscreen-actions.ts';

interface Props {
  /** What fills the window behind the interface, normally a `RenderingSurface`. */
  surface?: ReactNode | undefined;
  /** The interface. Over a surface, only its elements receive the pointer, not the gaps. */
  children: ReactNode;
}

/**
 * Hosts every screen. Stays mounted for as long as the application runs, so input, full
 * screen and preferences do not depend on the screen that is shown.
 */
export function ApplicationShell({ surface, children }: Props) {
  useInputSystem();
  useGameUi();
  useFullscreenActions();
  useEffect(() => displaySystem.start(), []);
  useEffect(() => startPwa(), []);

  const uiScale = useDisplayPreferences((state) => state.uiScale);
  useEffect(() => {
    // Read by globals.css.
    document.documentElement.style.setProperty('--ui-scale', String(uiScale));
  }, [uiScale]);

  return (
    <div className="dark fixed inset-0 isolate overflow-hidden bg-background text-foreground scheme-dark">
      {/* Outside the boundary, the overlay still offers a way out of full screen. */}
      <ErrorBoundary
        fallback={
          <p role="alert" className="p-6">
            Something went wrong. Reload the page.
          </p>
        }
      >
        {surface !== undefined && <div className="absolute inset-0">{surface}</div>}
        <div
          className={
            surface === undefined
              ? 'absolute inset-0 overflow-auto overscroll-none'
              : 'pointer-events-none absolute inset-0 *:pointer-events-auto'
          }
        >
          {children}
        </div>
      </ErrorBoundary>
      <ApplicationOverlay />
    </div>
  );
}
