import { hexKey, worldToHex } from '@mortal-odyssey/game-core';
import { useEffect, useMemo } from 'react';
import { DataTexture, LinearFilter, MeshBasicMaterial, PlaneGeometry } from 'three';

import type { BoardModel } from '../adapters/board-model.ts';
import { blurGround, groundAreaOf, rasterizeGround } from './ground-map.ts';

const MARGIN = 3;
const TEXELS_PER_RADIUS = 5;
const BLUR = 4;

interface Props {
  model: BoardModel;
  /** Darkness below the board, from 0 to 1. */
  strength: number;
  /** The shadow falls to the other side. */
  sun: readonly [number, number, number];
}

/**
 * The soft shadow of the board itself on a ground that is not drawn, so that it rests somewhere
 * instead of hanging in the air. Made once per outline. What is on the tiles makes no difference.
 */
export function BoardShade({ model, strength, sun }: Props) {
  const { tiles, tilesByKey, bounds, layout } = model;
  // Exploration makes new models of the same board. The outline stays.
  const outline = tiles
    .map(({ view }) => hexKey(view.coordinate))
    .sort()
    .join(' ');
  const texture = useMemo(() => {
    const { tileRadius } = layout;
    const area = groundAreaOf(bounds, MARGIN * tileRadius);
    const size = {
      columns: Math.ceil((area.width * TEXELS_PER_RADIUS) / tileRadius),
      rows: Math.ceil((area.depth * TEXELS_PER_RADIUS) / tileRadius),
    };
    const covered = blurGround(
      rasterizeGround(area, size, (x, z) =>
        tilesByKey.has(hexKey(worldToHex({ x, z }, tileRadius))) ? 1 : 0,
      ),
      size,
      BLUR,
    );
    const pixels = new Uint8Array(covered.length * 4).fill(255);
    for (const [index, value] of covered.entries()) pixels[index * 4 + 3] = Math.round(value * 255);
    const result = new DataTexture(pixels, size.columns, size.rows);
    result.minFilter = result.magFilter = LinearFilter;
    // Rows go from north to south, and a texture starts at the bottom of a plane.
    result.flipY = false;
    result.needsUpdate = true;
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the outline stands for the tiles
  }, [outline, layout, bounds]);
  useEffect(
    () => () => {
      texture.dispose();
    },
    [texture],
  );
  const { tileRadius, tileThickness } = layout;
  const { minX, minZ, width, depth } = groundAreaOf(bounds, MARGIN * tileRadius);
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(width, depth);
    const uvs = plane.getAttribute('uv');
    for (let index = 0; index < uvs.count; index += 1) uvs.setY(index, 1 - uvs.getY(index));
    return plane.rotateX(-Math.PI / 2);
  }, [width, depth]);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        color: '#10171c',
        map: texture,
        transparent: true,
        opacity: strength,
        depthWrite: false,
        toneMapped: false,
      }),
    [texture, strength],
  );
  useEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry],
  );
  useEffect(
    () => () => {
      material.dispose();
    },
    [material],
  );
  const length = (0.9 * tileThickness) / sun[1];
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[
        minX + width / 2 - sun[0] * length,
        bounds.minY - tileThickness - 0.02,
        minZ + depth / 2 - sun[2] * length,
      ]}
      renderOrder={-50}
    />
  );
}
