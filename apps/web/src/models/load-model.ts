import { PropertyBinding, Texture, type AnimationClip, type Group, type Material } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { isMesh, measureModel, type ModelMetrics } from './measure-model.ts';

export interface LoadedModel {
  scene: Group;
  clips: AnimationClip[];
  metrics: ModelMetrics;
  /** Frees GPU memory. Call it once, after removing the model from the scene. */
  dispose: () => void;
}

const GLB_MAGIC = 0x46546c67;

/**
 * Loads a GLB that belongs to the caller. Nothing is cached or shared, so disposing one model
 * never affects another.
 */
export async function loadModel(url: string, signal: AbortSignal): Promise<LoadedModel> {
  const response = await fetch(url, { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const buffer = await response.arrayBuffer();
  if (response.headers.get('content-type')?.includes('text/html')) {
    // The development server answers unknown files with the application's page.
    throw new Error(`${url} does not exist. Generate the asset, then run "pnpm assets:manifest"`);
  }
  if (buffer.byteLength < 12 || new DataView(buffer).getUint32(0, true) !== GLB_MAGIC) {
    throw new Error(`${url} is not a GLB file. Run "pnpm assets:validate"`);
  }

  const { scene, animations } = await new GLTFLoader().parseAsync(buffer, '').catch((error) => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${url} could not be parsed: ${reason}`);
  });
  const metrics = measureModel(scene);
  if (metrics.meshCount === 0) throw new Error(`${url} contains no geometry`);
  return {
    scene,
    clips: animations,
    metrics,
    dispose: () => {
      disposeModel(scene);
    },
  };
}

/** Whether a clip moves anything in the model. */
export const isPlayable = (clip: AnimationClip, root: Group) =>
  clip.duration > 0 &&
  clip.tracks.some(({ name }) => {
    const { nodeName } = PropertyBinding.parseTrackName(name);
    return Boolean(PropertyBinding.findNode(root, nodeName));
  });

export function modelMaterials(root: Group): Set<Material> {
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (isMesh(object)) for (const material of [object.material].flat()) materials.add(material);
  });
  return materials;
}

function disposeModel(root: Group): void {
  for (const material of modelMaterials(root)) {
    for (const value of Object.values(material) as unknown[]) {
      if (!(value instanceof Texture)) continue;
      value.dispose();
      if (typeof ImageBitmap !== 'undefined' && value.image instanceof ImageBitmap) {
        value.image.close();
      }
    }
    material.dispose();
  }
  root.traverse((object) => {
    if (isMesh(object)) object.geometry.dispose();
  });
}
