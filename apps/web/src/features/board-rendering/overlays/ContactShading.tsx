import { useEffect, useMemo } from 'react';
import { DataTexture, LinearFilter, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three';

import { Instances } from '../terrain/Instances.tsx';
import type { WorldPoint } from '../types.ts';

export interface Contact {
  readonly position: WorldPoint;
  /** Half the width of what touches the ground, in world units. */
  readonly radius: number;
}

const TEXELS = 32;
const OPACITY = 0.5;

/**
 * Soft darkness where something stands on the ground. One draw call for all of them: rendering the
 * scene again from below, as contact shadows usually do, would cost another picture per frame.
 */
export function ContactShading({ contacts }: { contacts: readonly Contact[] }) {
  const { geometry, material, texture } = useMemo(() => createResources(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
    [geometry, material, texture],
  );
  const placements = useMemo(
    () =>
      contacts.map(({ position: { x, y, z }, radius }) =>
        new Matrix4().makeScale(radius * 2, 1, radius * 2).setPosition(x, y + 0.012, z),
      ),
    [contacts],
  );
  return <Instances geometry={geometry} material={material} placements={placements} />;
}

function createResources() {
  const pixels = new Uint8Array(TEXELS * TEXELS * 4).fill(255);
  for (let index = 0; index < TEXELS * TEXELS; index += 1) {
    const x = ((index % TEXELS) + 0.5) / TEXELS - 0.5;
    const y = (Math.floor(index / TEXELS) + 0.5) / TEXELS - 0.5;
    const rest = Math.max(0, 1 - 2 * Math.hypot(x, y));
    pixels[index * 4 + 3] = Math.round(255 * rest * rest * (3 - 2 * rest));
  }
  const texture = new DataTexture(pixels, TEXELS, TEXELS);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return {
    texture,
    geometry: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    material: new MeshBasicMaterial({
      color: '#2a1d10',
      map: texture,
      transparent: true,
      opacity: OPACITY,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -7000,
    }),
  };
}
