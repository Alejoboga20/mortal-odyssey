import { OrbitControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Mesh } from 'three';

import { useGraphicsSettings } from '../../hooks/use-display.ts';
import { useDiagnosticsStore } from '../../stores/diagnostics-store.ts';
import { SceneCanvas } from '../SceneCanvas.tsx';

function RotatingShape() {
  const mesh = useRef<Mesh>(null);

  useFrame((_, delta) => {
    // Read without subscribing: per-frame work must not trigger React renders.
    if (!mesh.current || !useDiagnosticsStore.getState().isRotating) return;
    mesh.current.rotation.x += delta * 0.5;
    mesh.current.rotation.y += delta;
  });

  return (
    <mesh ref={mesh} position={[0, 1, 0]} castShadow>
      <boxGeometry />
      <meshStandardMaterial color="#888888" />
    </mesh>
  );
}

/** Verifies the rendering stack. Unrelated to any future game scene. */
export default function DiagnosticScene() {
  const { shadowsEnabled, shadowMapSize } = useGraphicsSettings();
  return (
    <SceneCanvas camera={{ position: [3, 3, 3], fov: 45 }}>
      <ambientLight intensity={0.5} />
      <directionalLight
        // Three.js never resizes an existing shadow map, so a new size needs a new light.
        key={shadowMapSize}
        position={[3, 5, 2]}
        intensity={2}
        castShadow={shadowsEnabled}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
      />
      <RotatingShape />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6, 6]} />
        <meshStandardMaterial color="#dddddd" />
      </mesh>
      <OrbitControls target={[0, 0.75, 0]} />
    </SceneCanvas>
  );
}
