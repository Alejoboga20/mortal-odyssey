import { useFrame } from '@react-three/fiber';
import { hexEquals } from '@mortal-odyssey/game-core';
import { useRef } from 'react';
import type { Group } from 'three';

import { findTile } from '../../features/board-rendering/index.ts';
import { useBoard } from '../../features/board-rendering/scene.ts';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { CHARACTER_LOOKS, type CharacterLook } from './character-looks.ts';
import { CHARACTER_IDS, type CharacterId } from './party.ts';
import { positionOf } from './sandbox-board.ts';
import { motionSeconds, pointOnWay, spreadOnTile } from './token-motion.ts';

const ACTIVE_COLOR = '#22d3ee';

/** The four characters, where the session says they are. */
export function CharacterTokens() {
  return CHARACTER_IDS.map((id) => <Token key={id} id={id} />);
}

function Token({ id }: { id: CharacterId }) {
  const { model } = useBoard();
  const isActive = useBoardSandboxStore((state) => state.activeCharacter === id);
  const group = useRef<Group>(null);
  // A move that was made before the token appeared is over.
  const motion = useRef({ move: useBoardSandboxStore.getState().lastMove, elapsed: Infinity });

  useFrame((_, delta) => {
    if (!group.current) return;
    const { game, lastMove } = useBoardSandboxStore.getState();
    const position = positionOf(game.session, id);
    motion.current =
      motion.current.move === lastMove
        ? { move: lastMove, elapsed: motion.current.elapsed + delta }
        : { move: lastMove, elapsed: 0 };

    const way = lastMove?.characterId === id ? lastMove.path : [position];
    const points = way.flatMap((coordinate) => findTile(model, coordinate)?.surface ?? []);
    const point = pointOnWay(points, Math.min(motion.current.elapsed, motionSeconds(points)));
    group.current.visible = point !== undefined;
    if (!point) return;
    const sharing = CHARACTER_IDS.filter((other) =>
      hexEquals(positionOf(game.session, other), position),
    );
    const { tileRadius } = model.layout;
    const spread = spreadOnTile(sharing.indexOf(id), sharing.length);
    group.current.position.set(
      point.x + spread.x * tileRadius,
      point.y,
      point.z + spread.z * tileRadius,
    );
  });

  const look = CHARACTER_LOOKS[id];
  return (
    <group ref={group} scale={model.layout.tileRadius}>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.34, 0.12, 24]} />
        <TokenMaterial look={look} />
      </mesh>
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.09, 0.22, 0.42, 16]} />
        <TokenMaterial look={look} />
      </mesh>
      <mesh position={[0, 0.68, 0]} castShadow receiveShadow>
        <Head shape={look.shape} />
        <TokenMaterial look={look} />
      </mesh>
      {isActive && (
        <mesh position={[0, 0.12, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.45, 0.05, 8, 32]} />
          <meshBasicMaterial color={ACTIVE_COLOR} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

const TokenMaterial = ({ look }: { look: CharacterLook }) => (
  <meshStandardMaterial color={look.color} roughness={0.5} />
);

function Head({ shape }: Pick<CharacterLook, 'shape'>) {
  switch (shape) {
    case 'ball':
      return <sphereGeometry args={[0.2, 20, 14]} />;
    case 'cube':
      return <boxGeometry args={[0.32, 0.32, 0.32]} />;
    case 'cone':
      return <coneGeometry args={[0.22, 0.42, 20]} />;
    case 'gem':
      return <octahedronGeometry args={[0.25]} />;
  }
}
