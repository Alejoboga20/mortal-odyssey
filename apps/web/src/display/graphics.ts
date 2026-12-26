import type { Size } from './types.ts';

export const GRAPHICS_QUALITIES = ['low', 'medium', 'high'] as const;
export type GraphicsQuality = (typeof GRAPHICS_QUALITIES)[number];

/** Share of the preset's resolution, per axis. */
export const RENDER_SCALES = [0.5, 0.75, 1] as const;
export type RenderScale = (typeof RENDER_SCALES)[number];

interface GraphicsPreset {
  /** Rendered pixels per CSS pixel, at most. */
  readonly maxPixelRatio: number;
  /** Rendered pixels in total, at most. Keeps high-density and 4K screens affordable. */
  readonly maxPixels: number;
  readonly shadowsEnabled: boolean;
  /** Width and height of each light's shadow map. */
  readonly shadowMapSize: number;
}

export interface GraphicsSettings extends GraphicsPreset {
  readonly quality: GraphicsQuality;
  readonly renderScale: RenderScale;
}

/** The only definition of what a quality means. Described in docs/DISPLAY_SYSTEM.md. */
export const GRAPHICS_PRESETS: Readonly<Record<GraphicsQuality, GraphicsPreset>> = {
  low: { maxPixelRatio: 1, maxPixels: 1920 * 1080, shadowsEnabled: false, shadowMapSize: 512 },
  medium: { maxPixelRatio: 1.5, maxPixels: 2560 * 1440, shadowsEnabled: true, shadowMapSize: 1024 },
  high: { maxPixelRatio: 2, maxPixels: 3840 * 2160, shadowsEnabled: true, shadowMapSize: 2048 },
};

export function resolveGraphicsSettings(
  quality: GraphicsQuality,
  renderScale: RenderScale,
): GraphicsSettings {
  return { ...GRAPHICS_PRESETS[quality], quality, renderScale };
}

/** Rendered pixels per CSS pixel for a surface. Never more than the screen can show. */
export function renderPixelRatio(
  { maxPixelRatio, maxPixels, renderScale }: GraphicsSettings,
  { width, height }: Size,
  devicePixelRatio: number,
): number {
  const affordable = Math.sqrt(maxPixels / Math.max(1, width * height));
  return Math.min(devicePixelRatio, maxPixelRatio, affordable) * renderScale;
}
