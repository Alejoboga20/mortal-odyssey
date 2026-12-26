import { useMemo } from 'react';
import { Object3D } from 'three';

import { useGraphicsSettings } from '../../../hooks/use-display.ts';
import type { BoardBounds } from '../adapters/board-model.ts';

/** Neutral light whose shadows cover the whole board. Not the game's lighting. */
export function BoardLights({ bounds }: { bounds: BoardBounds }) {
  const { shadowsEnabled, shadowMapSize } = useGraphicsSettings();
  const x = (bounds.minX + bounds.maxX) / 2;
  const z = (bounds.minZ + bounds.maxZ) / 2;
  // Mountains and trees reach beyond the tiles.
  const reach = bounds.radius + 2;
  // A light shines at an object, which has to be in the scene to have a place there.
  const target = useMemo(() => new Object3D(), []);
  return (
    <>
      <hemisphereLight args={['#ffffff', '#8a8a8a', 1.6]} />
      <group position={[x, 0, z]}>
        <primitive object={target} />
        <directionalLight
          // Three.js never resizes an existing shadow map, so a new size needs a new light.
          key={shadowMapSize}
          position={[reach * 0.8, reach * 1.6, reach * 0.6]}
          intensity={2}
          target={target}
          castShadow={shadowsEnabled}
          shadow-mapSize={[shadowMapSize, shadowMapSize]}
          shadow-normalBias={0.04}
        >
          <orthographicCamera
            attach="shadow-camera"
            args={[-reach, reach, reach, -reach, 0.1, reach * 4]}
          />
        </directionalLight>
      </group>
    </>
  );
}
