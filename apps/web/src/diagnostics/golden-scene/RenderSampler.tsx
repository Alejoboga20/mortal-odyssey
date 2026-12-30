import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Material, Object3D } from 'three';

import { isMesh } from '../../models/measure-model.ts';
import { useGoldenSceneStore } from './golden-scene-store.ts';

const SAMPLE_SECONDS = 1;

/** Reports once per second what the renderer really did. */
export function RenderSampler() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const frames = useRef<number[]>([]);
  const device = useMemo(() => {
    const context = gl.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    return String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  }, [gl]);
  useFrame((_, delta) => {
    frames.current.push(delta);
    const seconds = frames.current.reduce((sum, each) => sum + each, 0);
    if (seconds < SAMPLE_SECONDS) return;
    const sorted = frames.current.map((each) => each * 1000).sort((a, b) => a - b);
    const share = (part: number) => sorted[Math.floor((sorted.length - 1) * part)] ?? 0;
    const { render, memory, programs } = gl.info;
    useGoldenSceneStore.getState().update({
      sample: {
        framesPerSecond: Math.round((sorted.length / seconds) * 10) / 10,
        medianMilliseconds: share(0.5),
        slowMilliseconds: share(0.95),
        // Of the whole last picture, shadows included.
        drawCalls: render.calls,
        triangles: render.triangles,
        textures: memory.textures,
        geometries: memory.geometries,
        programs: programs?.length ?? 0,
        device,
        ...countScene(scene),
      },
    });
    frames.current = [];
  }, -1);
  return null;
}

function countScene(scene: Object3D) {
  const materials = new Set<Material>();
  let shadowCasters = 0;
  let skinnedMeshes = 0;
  scene.traverseVisible((object) => {
    if (!isMesh(object)) return;
    for (const material of [object.material].flat()) materials.add(material);
    if (object.castShadow) shadowCasters += 1;
    if ('isSkinnedMesh' in object) skinnedMeshes += 1;
  });
  return { materials: materials.size, shadowCasters, skinnedMeshes };
}
