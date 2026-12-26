import { useEffect } from 'react';

import { displaySystem } from '../../display/index.ts';
import { inputSystem } from '../../input/index.ts';

/** Lets any device at the screen control full screen, as far as the browser allows. */
export function useFullscreenActions(): void {
  useEffect(
    () =>
      inputSystem.onAction(({ action, type }) => {
        if (type !== 'pressed') return;
        // A key counts as user activation for a few seconds, so this works from the input
        // loop. A controller does not, and gets a notice that asks for a click.
        if (action === 'TOGGLE_FULLSCREEN') void displaySystem.toggleFullscreen();
        if (action === 'CANCEL') displaySystem.dismissFullscreenIssue();
      }),
    [],
  );
}
