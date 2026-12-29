/*
 * Faces of the committed models point outwards. A closed piece that is inside out still passes every
 * other check, but it is lit from the wrong side and its front is not drawn. Pieces with an open edge,
 * such as terrain without a bottom, have no inside and are not judged.
 */
import { readFileSync } from 'node:fs';

import { BoxGeometry, Mesh, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { loadDefinitions } from '../src/definitions.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { assetPaths, createWorkspace } from '../src/workspace.ts';

const committed = createWorkspace();
const isMesh = (object: Object3D): object is Mesh => 'isMesh' in object;

/** Volume of each closed piece, in cubic metres. Negative when its faces point inwards. */
function closedPieces(scene: Object3D) {
  // Exporters split vertices at hard edges and materials, so places identify them.
  const parents = new Map<string, string>();
  const root = (key: string): string => {
    let top = key;
    for (let next = parents.get(top); next !== undefined && next !== top; next = parents.get(top)) {
      top = next;
    }
    parents.set(key, top);
    return top;
  };
  const triangles: { keys: string[]; volume: number; middle: Vector3 }[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (!isMesh(mesh)) return;
    const { position } = mesh.geometry.attributes;
    const index = mesh.geometry.index;
    if (!position) return;
    const count = index?.count ?? position.count;
    for (let start = 0; start < count; start += 3) {
      const corners = [0, 1, 2].map((offset) =>
        new Vector3()
          .fromBufferAttribute(position, index ? index.getX(start + offset) : start + offset)
          .applyMatrix4(mesh.matrixWorld),
      ) as [Vector3, Vector3, Vector3];
      const keys = corners.map((corner) =>
        corner
          .toArray()
          .map((value) => Math.round(value * 1e5))
          .join(),
      ) as [string, string, string];
      for (const key of keys) if (!parents.has(key)) parents.set(key, key);
      parents.set(root(keys[1]), root(keys[0]));
      parents.set(root(keys[2]), root(keys[0]));
      const [a, b, c] = corners;
      triangles.push({
        keys,
        volume: a.dot(b.clone().cross(c)) / 6,
        middle: a.clone().add(b).add(c).divideScalar(3),
      });
    }
  });

  const pieces = new Map<
    string,
    { volume: number; edges: Map<string, number>; middle: Vector3; size: number }
  >();
  for (const { keys, volume, middle } of triangles) {
    const id = root(keys[0] ?? '');
    const piece = pieces.get(id) ?? {
      volume: 0,
      edges: new Map<string, number>(),
      middle: new Vector3(),
      size: 0,
    };
    pieces.set(id, piece);
    piece.volume += volume;
    piece.middle.add(middle);
    piece.size += 1;
    keys.forEach((from, corner) => {
      const to = keys[(corner + 1) % 3] ?? '';
      if (from === to) return;
      const [edge, way] = from < to ? [`${from} ${to}`, 1] : [`${to} ${from}`, -1];
      piece.edges.set(edge, (piece.edges.get(edge) ?? 0) + way);
    });
  }
  return [...pieces.values()]
    .filter(({ edges }) => [...edges.values()].every((sum) => sum === 0))
    .map(({ volume, middle, size }) => ({
      volume,
      size,
      at: middle
        .divideScalar(size)
        .toArray()
        .map((value) => Number(value.toFixed(3))),
    }));
}

describe('faces', () => {
  it('finds a piece that is inside out', () => {
    const box = new Mesh(new BoxGeometry(1, 2, 3));
    expect(closedPieces(box).map(({ volume }) => volume)).toEqual([expect.closeTo(6)]);
    // Reversing the order of the corners turns every face around.
    box.geometry.setIndex([...(box.geometry.index?.array ?? [])].reverse());
    expect(closedPieces(box).map(({ volume }) => volume)).toEqual([expect.closeTo(-6)]);
  });

  it.each(loadDefinitions(committed).map(({ id }) => id))('of %s point outwards', async (id) => {
    const definition = loadDefinitions(committed).find((each) => each.id === id);
    if (!definition) throw new Error(`${id} is not registered`);
    const { model } = await inspectGlb(readFileSync(assetPaths(committed, definition).glb));
    if (!model) throw new Error(`${id} cannot be loaded`);
    const pieces = closedPieces(model.scene);
    expect(pieces.filter(({ volume }) => volume < -1e-9)).toEqual([]);
  });
});
