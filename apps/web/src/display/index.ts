/**
 * Entry point of display management. Scenes and interface code import from here and never
 * use the Fullscreen API or choose rendering settings themselves. See docs/DISPLAY_SYSTEM.md.
 */
import { DisplaySystem } from './display-system.ts';

export {
  GRAPHICS_QUALITIES,
  RENDER_SCALES,
  renderPixelRatio,
  resolveGraphicsSettings,
  type GraphicsSettings,
} from './graphics.ts';
export { UI_SCALES, useDisplayPreferences, type DisplayPreferences } from './preferences.ts';
export type { DisplayState, FullscreenIssue, FullscreenState, Size, WindowKind } from './types.ts';

/** The application's only instance. The application shell starts it. */
export const displaySystem = new DisplaySystem();
