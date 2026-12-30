/*
 * The atmospheres of the Art Direction Document, section 08. An atmosphere changes light, fog and
 * background together, never the materials of a model. Values are provisional.
 */

export interface Atmosphere {
  readonly sun: {
    readonly color: string;
    readonly intensity: number;
    /** From the ground towards the light. */
    readonly direction: readonly [x: number, y: number, z: number];
  };
  /** Strength of the generated surroundings, which light the shadows and which metal mirrors. */
  readonly environment: number;
  /** Behind the board. `glow` is the light around its middle. */
  readonly backdrop: { readonly top: string; readonly bottom: string; readonly glow: string };
  /** Shadow of the whole board on the invisible ground below it, from 0 to 1. */
  readonly boardShade: number;
  /** Clouds over unknown tiles: where the light falls on them, and where it does not. */
  readonly fog: { readonly light: string; readonly shade: string };
}

export const ATMOSPHERES = {
  /** The default, and the light in which all models were approved. */
  'mediterranean-day': {
    sun: { color: '#fff0d8', intensity: 2.3, direction: [0.9, 1.5, 0.8] },
    environment: 0.72,
    backdrop: { top: '#a9b0ab', bottom: '#8d918a', glow: '#d3d0c2' },
    boardShade: 0.42,
    fog: { light: '#e2e3dc', shade: '#8295a3' },
  },
  /** A visual fixture for a displeased god. When it applies is a decision of the game, not made here. */
  'divine-storm': {
    sun: { color: '#c3d2ec', intensity: 1.25, direction: [-0.7, 1.4, 0.9] },
    environment: 0.42,
    backdrop: { top: '#363f4d', bottom: '#2b323d', glow: '#5b6779' },
    boardShade: 0.6,
    fog: { light: '#8b97aa', shade: '#3c4656' },
  },
} as const satisfies Record<string, Atmosphere>;

export type AtmosphereId = keyof typeof ATMOSPHERES;
export const ATMOSPHERE_IDS = Object.keys(ATMOSPHERES) as AtmosphereId[];
export const DEFAULT_ATMOSPHERE: AtmosphereId = 'mediterranean-day';
