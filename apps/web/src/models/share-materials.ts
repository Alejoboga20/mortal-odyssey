import type { Material, MeshStandardMaterial, Object3D } from 'three';

import { isMesh } from './measure-model.ts';

/**
 * Lets equal materials of different files be one. Every asset brings its own copy of a preset, such as
 * `bronze`, because files stand alone. In a scene, copies only cost changes of state.
 *
 * @param variantOf Meshes with another variant get a material of their own, even if theirs are equal.
 * @param onCreate Called once for each material that is left.
 */
export function shareMaterials(
  roots: Iterable<Object3D>,
  variantOf: (root: Object3D, mesh: Object3D) => string,
  onCreate: (material: Material, variant: string) => void,
): number {
  const shared = new Map<string, Material>();
  const share = (material: Material, variant: string) => {
    const key = `${variant} ${describeMaterial(material)}`;
    let known = shared.get(key);
    if (!known) {
      known = material.clone();
      shared.set(key, known);
      onCreate(known, variant);
    }
    return known;
  };
  for (const root of roots) {
    root.traverse((object) => {
      if (!isMesh(object)) return;
      const variant = variantOf(root, object);
      object.material = Array.isArray(object.material)
        ? object.material.map((material) => share(material, variant))
        : share(object.material, variant);
    });
  }
  return shared.size;
}

/** Everything that the presets of the pipeline set. Materials with a texture are never equal. */
function describeMaterial(material: Material): string {
  const { name, side, vertexColors, transparent, opacity } = material;
  const { color, roughness, metalness, emissive, map } = material as Partial<MeshStandardMaterial>;
  return JSON.stringify([
    name,
    material.type,
    side,
    vertexColors,
    transparent,
    opacity,
    color?.getHex(),
    roughness,
    metalness,
    emissive?.getHex(),
    map ? material.uuid : null,
  ]);
}
