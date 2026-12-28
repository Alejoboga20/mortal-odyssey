import type { AssetDimensions } from '@mortal-odyssey/contracts';
import { Box3, Vector3, type Material, type Mesh, type Object3D } from 'three';

export interface ModelMetrics {
  vertexCount: number;
  triangleCount: number;
  meshCount: number;
  materialCount: number;
  dimensions: AssetDimensions;
}

export const isMesh = (object: Object3D): object is Mesh => 'isMesh' in object;

const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** Counts what is really in memory, the same way as tools/assets/src/inspect-glb.ts. */
export function measureModel(root: Object3D): ModelMetrics {
  let vertexCount = 0;
  let triangleCount = 0;
  let meshCount = 0;
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (!isMesh(object)) return;
    const vertices = object.geometry.getAttribute('position').count;
    meshCount += 1;
    vertexCount += vertices;
    triangleCount += (object.geometry.index?.count ?? vertices) / 3;
    for (const material of [object.material].flat()) materials.add(material);
  });
  // Skinned vertices follow their bones, which must be in place first.
  root.updateMatrixWorld(true);
  const { x, y, z } = new Box3().setFromObject(root, true).getSize(new Vector3());
  return {
    vertexCount,
    triangleCount,
    meshCount,
    materialCount: materials.size,
    dimensions: { x: round(x), y: round(y), z: round(z) },
  };
}

/** Distance between grid lines, in metres: a power of ten that suits the size of a model. */
export function gridCellSize({ x, y, z }: AssetDimensions): number {
  return 10 ** Math.floor(Math.log10(Math.max(x, y, z, 1e-3)));
}
