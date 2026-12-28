import { ContactShadows } from '@react-three/drei';
import { useMemo } from 'react';
import { Object3D } from 'three';

import { useGraphicsSettings } from '../../hooks/use-display.ts';
import { ReflectionEnvironment, TrueColors } from './ReflectionEnvironment.tsx';

interface Props {
  /** Radius around the middle of the scene that shadows cover. */
  reach: number;
  /** Where contact shadows are worth their cost. */
  contact?: { position: readonly [number, number, number]; size: number };
}

/**
 * Candidate for the "Mediterranean Day" of the Art Direction Document, section 08: warm sun, soft
 * sky fill, reflections for metal, contact shadows. Values are provisional.
 */
export function DioramaLights({ reach, contact }: Props) {
  const { shadowsEnabled, shadowMapSize } = useGraphicsSettings();
  const target = useMemo(() => new Object3D(), []);
  return (
    <>
      <TrueColors />
      <ReflectionEnvironment intensity={0.72} />
      <primitive object={target} />
      <directionalLight
        // Three.js never resizes an existing shadow map, so a new size needs a new light.
        key={shadowMapSize}
        position={[reach * 0.9, reach * 1.5, reach * 0.8]}
        color="#fff0d8"
        intensity={2.3}
        target={target}
        castShadow={shadowsEnabled}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-normalBias={0.018}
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
