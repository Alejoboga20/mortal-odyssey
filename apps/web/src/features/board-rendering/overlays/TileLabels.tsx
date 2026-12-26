import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Quaternion } from 'three';

import { findTile } from '../adapters/board-model.ts';
import { useBoard } from '../components/board-context.ts';
import type { HexCoordinate } from '../types.ts';
import { LabelSheet } from './label-sheet.ts';

export interface TileLabel {
  readonly coordinate: HexCoordinate;
  readonly text: string;
}

interface Props {
  /** Keep the array's identity while it does not change. */
  labels: readonly TileLabel[];
  /** Distance from the middle of the tile, up on the screen, for a tile of radius 1. */
  offset?: number;
}

const LIFT = 0.1;

/** Short texts that face the camera and are never hidden, such as coordinates or costs. */
export function TileLabels({ labels, offset = 0 }: Props) {
  const { model } = useBoard();
  const sheet = useMemo(() => {
    const { tileRadius } = model.layout;
    const placed = labels.flatMap(({ coordinate, text }) => {
      const surface = findTile(model, coordinate)?.surface;
      return surface ? { text, position: { ...surface, y: surface.y + LIFT * tileRadius } } : [];
    });
    return new LabelSheet(placed, tileRadius, offset);
  }, [model, labels, offset]);
  useEffect(
    () => () => {
      sheet.dispose();
    },
    [sheet],
  );

  const faced = useRef<{ sheet: LabelSheet; orientation: Quaternion } | null>(null);
  useFrame(({ camera }) => {
    const { current } = faced;
    if (current?.sheet === sheet && current.orientation.equals(camera.quaternion)) return;
    sheet.face(camera.quaternion);
    faced.current = { sheet, orientation: camera.quaternion.clone() };
  });

  return (
    <mesh geometry={sheet.geometry} frustumCulled={false} renderOrder={1}>
      <meshBasicMaterial map={sheet.texture} transparent depthTest={false} toneMapped={false} />
    </mesh>
  );
}
