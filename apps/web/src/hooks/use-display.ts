import { useStore } from 'zustand';

import {
  displaySystem,
  resolveGraphicsSettings,
  useDisplayPreferences,
  type DisplayState,
  type GraphicsSettings,
} from '../display/index.ts';

/** Observes full screen, the window and the viewport, which change rarely. */
export function useDisplayState<T>(selector: (state: DisplayState) => T): T {
  return useStore(displaySystem.store, selector);
}

/** The settings that scenes must follow, such as whether lights cast shadows. */
export function useGraphicsSettings(): GraphicsSettings {
  const quality = useDisplayPreferences((state) => state.quality);
  const renderScale = useDisplayPreferences((state) => state.renderScale);
  return resolveGraphicsSettings(quality, renderScale);
}
