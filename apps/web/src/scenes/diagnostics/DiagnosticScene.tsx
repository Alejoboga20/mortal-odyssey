import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Mesh } from 'three';

import { useDiagnosticsStore } from '../../stores/diagnostics-store.ts';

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
export default function DiagnosticScene({ onContextLost }: { onContextLost: () => void }) {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ position: [3, 3, 3], fov: 45 }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', onContextLost, { once: true });
      }}
    >
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 5, 2]} intensity={2} castShadow />
      <RotatingShape />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6, 6]} />
        <meshStandardMaterial color="#dddddd" />
      </mesh>
      <OrbitControls target={[0, 0.75, 0]} />
    </Canvas>
  );
}
