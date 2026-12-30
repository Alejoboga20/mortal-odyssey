import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { expect, it, vi } from 'vitest';

import { shareMaterials } from './share-materials.ts';

const modelOf = (...materials: MeshStandardMaterial[]) => {
  const root = new Group();
  for (const material of materials) root.add(new Mesh(new BoxGeometry(), material));
  return root;
};
const bronze = (color = '#ab8650') =>
  Object.assign(new MeshStandardMaterial({ color, metalness: 0.8 }), { name: 'bronze' });
const materialsOf = (root: Group) => root.children.map((mesh) => (mesh as Mesh).material);

it('makes equal materials of different files one, and keeps others apart', () => {
  const [helmet, shield] = [modelOf(bronze()), modelOf(bronze(), bronze('#000000'))];
  expect(shareMaterials([helmet, shield], () => '', vi.fn())).toBe(2);
  expect(materialsOf(shield)[0]).toBe(materialsOf(helmet)[0]);
  expect(materialsOf(shield)[1]).not.toBe(materialsOf(shield)[0]);
});

it('does not change the look of a material, or the one of the file', () => {
  const original = bronze();
  const model = modelOf(original);
  shareMaterials(
    [model],
    () => '',
    (material) => {
      material.alphaToCoverage = true;
    },
  );
  const [shared] = materialsOf(model) as MeshStandardMaterial[];
  expect(shared?.color.equals(original.color)).toBe(true);
  expect(shared?.metalness).toBe(0.8);
  expect(original.alphaToCoverage).toBe(false);
});

it('keeps variants apart, so that trees can fade and the ground below them cannot', () => {
  const ground = bronze();
  const model = modelOf(ground, ground);
  const created = vi.fn();
  shareMaterials([model], (_, mesh) => (mesh === model.children[0] ? 'trees' : 'ground'), created);
  const [trees, rest] = materialsOf(model);
  expect(trees).not.toBe(rest);
  expect(created.mock.calls.map(([, variant]) => variant as string)).toEqual(['trees', 'ground']);
});
