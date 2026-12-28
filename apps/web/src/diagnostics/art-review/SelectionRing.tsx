import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { ConeGeometry, RingGeometry, type Group } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ARCS = 4;

/**
 * Drawn by the renderer, never part of a miniature. Arcs and pointers turn slowly, so that shape
 * and movement tell it apart, not only color.
 */
export function SelectionRing({ radius, height }: { radius: number; height: number }) {
  const ring = useRef<Group>(null);
  const geometry = useMemo(() => {
    const parts = [];
    for (let index = 0; index < ARCS; index += 1) {
      const start = (index * 2 * Math.PI) / ARCS;
      parts.push(
        new RingGeometry(radius * 0.93, radius, 14, 1, start + 0.16, (2 * Math.PI) / ARCS - 0.32),
      );
      // Flat arrowheads in the gaps that point at the character.
      parts.push(
        new ConeGeometry(radius * 0.065, radius * 0.17, 3)
          .scale(1, 1, 0.001)
          .translate(0, -radius * 0.97, 0)
          .scale(1, -1, 1)
          .rotateZ(start - Math.PI / 2)
          .toNonIndexed(),
      );
    }
    const flat = parts.map((part) => {
      const plain = part.index ? part.toNonIndexed() : part;
      return plain;
    });
    const merged = mergeGeometries(flat).rotateX(-Math.PI / 2);
    for (const part of [...parts, ...flat]) part.dispose();
    return merged;
  }, [radius]);
  useEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry],
  );
  useFrame((_, delta) => {
    if (ring.current) ring.current.rotation.y += delta * 0.5;
  });
  return (
    <group ref={ring} position={[0, height, 0]}>
      <mesh geometry={geometry}>
        <meshBasicMaterial
          color="#ffd76a"
          toneMapped={false}
          side={2}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>
    </group>
  );
}
