import { ContactShadows } from '@react-three/drei';
import { useMemo } from 'react';
import { Object3D } from 'three';

import { useGraphicsSettings } from '../../hooks/use-display.ts';
import { ATMOSPHERES, DEFAULT_ATMOSPHERE, type AtmosphereId } from './atmospheres.ts';
import { ReflectionEnvironment, TrueColors } from './ReflectionEnvironment.tsx';

interface Props {
  /** Radius around the middle of the scene that shadows cover. */
  reach: number;
  /** Where contact shadows are worth their cost. */
  contact?: { position: readonly [number, number, number]; size: number };
  atmosphere?: AtmosphereId;
}

/** In texels of the shadow map, which grow with the scene. Less, and flat ground shadows itself. */
const SHADOW_BIAS = 2.2;

/**
 * The light of every scene with approved models: sun, soft sky fill, reflections for metal, contact
 * shadows. Colors and strengths come from `ATMOSPHERES`, so that no scene has its own.
 */
export function DioramaLights({ reach, contact, atmosphere = DEFAULT_ATMOSPHERE }: Props) {
  const { sun, environment } = ATMOSPHERES[atmosphere];
  const [x, y, z] = sun.direction;
  const { shadowsEnabled, shadowMapSize } = useGraphicsSettings();
  const target = useMemo(() => new Object3D(), []);
  return (
    <>
      <TrueColors />
      <ReflectionEnvironment intensity={environment} />
      <primitive object={target} />
      <directionalLight
        // Three.js never resizes an existing shadow map, so a new size needs a new light.
        key={shadowMapSize}
        position={[reach * x, reach * y, reach * z]}
        color={sun.color}
        intensity={sun.intensity}
        target={target}
        castShadow={shadowsEnabled}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-normalBias={Math.max(0.018, (reach * 2 * SHADOW_BIAS) / shadowMapSize)}
        shadow-radius={2}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-reach, reach, reach, -reach, 0.1, reach * 4]}
        />
      </directionalLight>
      {contact && shadowsEnabled && (
        <ContactShadows
          position={[...contact.position]}
          scale={contact.size}
          far={0.28}
          blur={1.1}
          opacity={0.75}
          resolution={512}
          color="#2a1d10"
        />
      )}
    </>
  );
}
