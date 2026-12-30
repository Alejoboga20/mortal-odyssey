import type { BoardEffects } from '../../features/board-rendering/atmosphere/board-effects.ts';
import type { Models } from '../../hooks/use-models.ts';
import { isMesh } from '../../models/measure-model.ts';
import { shareMaterials } from '../../models/share-materials.ts';
import { FIGURE_ASSETS } from './figures.ts';

const isScenery = (id: string) =>
  id.startsWith('prop-') || id.startsWith('building-') || id.startsWith('architecture-');

/**
 * Prepares loaded files for this scene, once: shadows, one material for equal ones, and the effects of the board.
 * Geometry, colors and every other property stay as they were approved.
 */
export function prepareModels(models: Models, effects: BoardEffects): void {
  const ids = new Map([...models].map(([id, { scene }]) => [scene as unknown, id]));
  for (const { scene } of models.values()) {
    scene.traverse((object) => {
      if (!isMesh(object)) return;
      object.castShadow = object.receiveShadow = true;
      // Animation moves skinned meshes out of the bounds of their rest pose.
      if ('isSkinnedMesh' in object) object.frustumCulled = false;
    });
  }
  shareMaterials(
    [...models.values()].map(({ scene }) => scene),
    (root, mesh) => {
      const id = ids.get(root) ?? '';
      if (FIGURE_ASSETS.includes(id)) return 'figure';
      return isScenery(id) || mesh.name === 'trees' ? 'scenery' : 'ground';
    },
    (material, variant) => {
      // Figures are only drawn where they can be seen, so they have nothing to do with fog.
      if (variant !== 'figure') effects.applyTo(material, { isOccluder: variant === 'scenery' });
    },
  );
}
