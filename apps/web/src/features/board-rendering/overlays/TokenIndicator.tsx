import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConeGeometry, RingGeometry, type BufferGeometry, type Group } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { prefersLessMotion } from '../less-motion.ts';

/**
 * - `selected`: arcs with arrowheads that turn slowly.
 * - `companion`: a thin closed ring.
 * - `threat`: a ring with teeth that point inwards.
 */
export type TokenIndicatorKind = 'selected' | 'companion' | 'threat';

const COLORS: Readonly<Record<TokenIndicatorKind, string>> = {
  selected: '#ffd76a',
  companion: '#dff1f4',
  threat: '#e2503c',
};

/**
 * Pulls indicators towards the camera by a few hundredths of a tile, past the small mounds of the ground,
 * which would otherwise cut holes into them.
 */
const DEPTH_BIAS = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -9000 };

/**
 * Whom a miniature belongs to, on the ground around it. Drawn by the renderer and never part of a
 * model. Shape and movement tell the kinds apart, not only their color.
 */
export function TokenIndicator({ kind, radius }: { kind: TokenIndicatorKind; radius: number }) {
  const turning = useRef<Group>(null);
  const { mark, edge } = useMemo(() => createShapes(kind, radius), [kind, radius]);
  useEffect(
    () => () => {
      mark.dispose();
      edge.dispose();
    },
    [mark, edge],
  );
  const [isTurning] = useState(() => kind === 'selected' && !prefersLessMotion());
  useFrame((_, delta) => {
    if (isTurning && turning.current) turning.current.rotation.y += delta * 0.5;
  });
  return (
    <group ref={turning} position={[0, 0.02, 0]}>
      {/* Dark around the mark: pale ground would swallow it. */}
      <mesh geometry={edge}>
        <meshBasicMaterial
          color="#1c1509"
          transparent
          opacity={0.42}
          depthWrite={false}
          {...DEPTH_BIAS}
        />
      </mesh>
      <mesh geometry={mark} position={[0, 0.004, 0]} renderOrder={1}>
        <meshBasicMaterial color={COLORS[kind]} toneMapped={false} transparent {...DEPTH_BIAS} />
      </mesh>
    </group>
  );
}

function createShapes(kind: TokenIndicatorKind, radius: number) {
  const width = kind === 'companion' ? 0.045 : 0.075;
  return { mark: shape(kind, radius, width, 0), edge: shape(kind, radius, width, 0.022) };
}

/** `grow` widens every part by that much on all sides. */
function shape(kind: TokenIndicatorKind, radius: number, width: number, grow: number) {
  const parts: BufferGeometry[] = [];
  const full = 2 * Math.PI;
  const arc = (start: number, length: number) => {
    const extra = length < full ? grow / radius : 0;
    parts.push(
      new RingGeometry(
        radius * (1 - width) - grow,
        radius + grow,
        Math.ceil(length * 10),
        1,
        start - extra,
        length + 2 * extra,
      ),
    );
  };
  /** Points from the ring to the middle, or away from it. */
  const tooth = (angle: number, length: number, breadth: number, at: number) => {
    parts.push(
      new ConeGeometry(breadth + grow * 1.5, length + grow * 2.5, 3)
        .scale(1, 1, 0.001)
        .rotateZ(Math.PI)
        .translate(0, at, 0)
        .rotateZ(angle - Math.PI / 2),
    );
  };
  if (kind === 'companion') arc(0, full);
  if (kind === 'selected') {
    for (let index = 0; index < 4; index += 1) {
      const start = (index * full) / 4;
      arc(start + 0.2, full / 4 - 0.4);
      tooth(start, radius * 0.2, radius * 0.085, radius * 0.97);
    }
  }
  if (kind === 'threat') {
    arc(0, full);
    for (let index = 0; index < 8; index += 1) {
      tooth((index * full) / 8, radius * 0.13, radius * 0.07, radius * (0.94 - width));
    }
  }
  const plain = parts.map((part) => {
    const result = part.index ? part.toNonIndexed() : part;
    return result;
  });
  const merged = mergeGeometries(plain).rotateX(-Math.PI / 2);
  for (const part of [...parts, ...plain]) part.dispose();
  return merged;
}
