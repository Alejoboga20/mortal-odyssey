/*
 * GR-05: what the variants of the temple share, on the committed models. See
 * docs/art-direction/TEMPLE.md.
 */
import { readFileSync } from 'node:fs';

import { Box3, type BufferGeometry, type Material, type Object3D, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { loadDefinitions } from '../src/definitions.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { assetPaths, createWorkspace } from '../src/workspace.ts';

const VARIANTS = ['building-temple-base', 'building-temple-zeus', 'building-temple-ares'];
const STRUCTURE = ['foundation', 'columns', 'room', 'entablature', 'roof'];

const workspace = createWorkspace();
const definitions = loadDefinitions(workspace);
const load = async (id: string) => {
  const definition = definitions.find((each) => each.id === id);
  if (!definition) throw new Error(`${id} is not registered`);
  const { model } = await inspectGlb(readFileSync(assetPaths(workspace, definition).glb));
  if (!model) throw new Error(`${id} cannot be loaded`);
  model.scene.updateMatrixWorld(true);
  return model.scene;
};
const node = (root: Object3D, name: string) => {
  const object = root.getObjectByName(name);
  if (!object) throw new Error(`There is no "${name}"`);
  return object;
};
const meshes = (root: Object3D) => {
  const found: { name: string; geometry: BufferGeometry; material: Material }[] = [];
  root.traverse((object) => {
    if ('geometry' in object) found.push(object as unknown as (typeof found)[number]);
  });
  return found;
};
/** Everything that is drawn: places, colors and materials. */
const contents = (root: Object3D) =>
  meshes(root).map(({ geometry, material }) => ({
    material: material.name,
    index: [...(geometry.index?.array ?? [])].join(),
    ...Object.fromEntries(
      ['position', 'normal', 'color'].map((name) => [
        name,
        [...geometry.getAttribute(name).array].join(),
      ]),
    ),
  }));

describe('the variants of the temple', () => {
  it('have the same structure, and ornaments of their own', async () => {
    const [plain, ...others] = await Promise.all(VARIANTS.map(load));
    if (!plain) throw new Error('There is no temple');
    expect(
      node(plain, 'structure')
        .children.map(({ name }) => name)
        .sort(),
    ).toEqual(STRUCTURE.toSorted());
    for (const other of others) {
      for (const name of STRUCTURE) {
        const [mine, theirs] = [contents(node(plain, name)), contents(node(other, name))];
        // Not the arrays themselves, whose difference would fill the screen.
        expect(JSON.stringify(mine) === JSON.stringify(theirs), name).toBe(true);
      }
      expect(contents(node(other, 'ornaments'))).not.toEqual(contents(node(plain, 'ornaments')));
    }
  });

  it('keep every ornament inside the footprint and on the building', async () => {
    for (const id of VARIANTS) {
      const scene = await load(id);
      const { min, max } = new Box3().setFromObject(node(scene, 'structure'), true);
      const size = max.clone().sub(min);
      const box = new Box3().setFromObject(node(scene, 'ornaments'), true);
      expect(Math.abs(box.min.x), id).toBeLessThanOrEqual(size.x / 2);
      expect(box.max.x, id).toBeLessThanOrEqual(size.x / 2);
      expect(Math.abs(box.min.z), id).toBeLessThanOrEqual(size.z / 2);
      expect(box.max.z, id).toBeLessThanOrEqual(size.z / 2);
      expect(box.min.y, id).toBeGreaterThan(0.2);
    }
  });

  it('show nothing of the gable ornament through the roof', async () => {
    for (const id of VARIANTS) {
      const scene = await load(id);
      const roof = node(scene, 'roof');
      const position = new Vector3();
      const down = new Raycaster();
      for (const { geometry } of meshes(node(scene, 'ornament-gable'))) {
        const points = geometry.getAttribute('position');
        for (let index = 0; index < points.count; index += 1) {
          position.fromBufferAttribute(points, index);
          down.set(new Vector3(position.x, 5, position.z), new Vector3(0, -1, 0));
          const [hit] = down.intersectObject(roof, true);
          expect(hit?.point.y ?? 9, id).toBeGreaterThan(position.y);
        }
      }
    }
  });
});
