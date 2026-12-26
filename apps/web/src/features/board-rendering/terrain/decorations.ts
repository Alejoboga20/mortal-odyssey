import type { ComponentType } from 'react';

import type { BoardTile } from '../adapters/board-model.ts';
import { ForestDecoration, MountainDecoration } from './PlaceholderDecorations.tsx';

/**
 * Draws what stands on all known tiles of one terrain. Replaceable by a component that uses a
 * GLB model: see docs/BOARD_RENDERING.md#asset-integration.
 */
export type DecorationComponent = ComponentType<{ readonly tiles: readonly BoardTile[] }>;

/** Primitive shapes that need no asset. */
export const PLACEHOLDER_DECORATIONS: Readonly<Record<string, DecorationComponent>> = {
  forest: ForestDecoration,
  mountain: MountainDecoration,
};
export const NO_DECORATIONS: Readonly<Record<string, DecorationComponent>> = {};
