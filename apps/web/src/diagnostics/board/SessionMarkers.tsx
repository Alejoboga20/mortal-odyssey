import type { HexCoordinate } from '@mortal-odyssey/game-core';
import type { ReactNode } from 'react';

import { findTile } from '../../features/board-rendering/index.ts';
import { useBoard } from '../../features/board-rendering/scene.ts';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { fixtureOf } from './diagnostic-game.ts';
import { gameplayOf } from './gameplay-fixtures.ts';

/**
 * Shows where the settlement, items and interactions are, on tiles that can be seen in the current
 * view. Technical shapes, not the look of buildings, resources or places in the game.
 */
export function SessionMarkers() {
  const { setup, session, completed } = useBoardSandboxStore((state) => state.game);
  const { interactions } = gameplayOf(fixtureOf(setup));
  return (
    <>
      <Marker at={session.settlement}>
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.36, 0.32, 0.3]} />
          <meshStandardMaterial color="#e7d8b5" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.43, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[0.32, 0.24, 4]} />
          <meshStandardMaterial color="#b4532a" roughness={0.8} />
        </mesh>
      </Marker>
      {session.caches.map(({ id, position }) => (
        <Marker key={id} at={position} side={-1}>
          <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.3, 0.24, 0.24]} />
            <meshStandardMaterial color="#8a5a2b" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.13, 0]}>
            <boxGeometry args={[0.32, 0.05, 0.26]} />
            <meshStandardMaterial color="#f2c14e" roughness={0.6} />
          </mesh>
        </Marker>
      ))}
      {interactions.map(({ id, position }) => {
        const color = completed.includes(id) ? '#868e96' : '#facc15';
        return (
          <Marker key={id} at={position}>
            <mesh position={[0, 0.25, 0]} castShadow>
              <cylinderGeometry args={[0.03, 0.03, 0.5, 8]} />
              <meshStandardMaterial color="#495057" />
            </mesh>
            <mesh position={[0, 0.62, 0]} castShadow>
              <octahedronGeometry args={[0.15]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} />
            </mesh>
          </Marker>
        );
      })}
    </>
  );
}

/** Towards the back of the tile, so that a character in the middle does not hide it. */
const OFFSET = { x: 0.3, z: -0.48 };

interface MarkerProps {
  at: HexCoordinate;
  /** Right (1) or left (-1), so that two on one tile do not overlap. */
  side?: 1 | -1;
  children: ReactNode;
}

function Marker({ at, side = 1, children }: MarkerProps) {
  const { model } = useBoard();
  const tile = findTile(model, at);
  if (!tile || tile.status === 'unknown') return null;
  const { x, y, z } = tile.surface;
  const { tileRadius } = model.layout;
  return (
    <group
      position={[x + side * OFFSET.x * tileRadius, y, z + OFFSET.z * tileRadius]}
      scale={tileRadius}
    >
      {children}
    </group>
  );
}
