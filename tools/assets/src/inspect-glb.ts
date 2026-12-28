import type { AssetIssue, AssetRuntimeStatistics } from '@mortal-odyssey/contracts';
import { validateBytes } from 'gltf-validator';
import { Box3, Texture, Vector3, type Material, type Mesh, type Object3D } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

export interface GlbInspection {
  issues: AssetIssue[];
  /** Null when the file cannot be loaded. */
  runtime: { statistics: AssetRuntimeStatistics; lowestPoint: number } | null;
  /** As loaded by Three.js. Null together with `runtime`. */
  model: Pick<GLTF, 'scene' | 'animations'> | null;
}

/** Parts of the glTF document that Three.js does not expose. */
interface GltfDocument {
  buffers?: { uri?: string }[];
  images?: { name?: string; mimeType?: string; uri?: string }[];
}

const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** Checks a file against the glTF specification and loads it as the game would. */
export async function inspectGlb(glb: Uint8Array): Promise<GlbInspection> {
  const issues: AssetIssue[] = [];
  let report;
  try {
    report = await validateBytes(glb, { format: 'glb', writeTimestamp: false, maxIssues: 50 });
  } catch (error) {
    issues.push({ severity: 'error', code: 'INVALID_GLB', message: String(error) });
    return { issues, runtime: null, model: null };
  }
  for (const { severity, code, message, pointer } of report.issues.messages) {
    if (severity > 1) continue;
    issues.push({
      severity: severity === 0 ? 'error' : 'warning',
      code,
      message: pointer ? `${message} (${pointer})` : message,
    });
  }

  let gltf: GLTF;
  try {
    gltf = await loadWithThree(glb);
  } catch (error) {
    issues.push({ severity: 'error', code: 'THREE_LOAD_FAILED', message: String(error) });
    return { issues, runtime: null, model: null };
  }

  const document = gltf.parser.json as GltfDocument;
  for (const { uri } of [...(document.buffers ?? []), ...(document.images ?? [])]) {
    if (uri !== undefined && !uri.startsWith('data:')) {
      issues.push({
        severity: 'error',
        code: 'EXTERNAL_RESOURCE',
        message: `Refers to "${uri}". Embed everything in the GLB`,
      });
    }
  }

  // Skinned vertices follow their bones, which must be in place first.
  gltf.scene.updateMatrixWorld(true);
  const counts = countGeometry(gltf.scene);
  const box = new Box3().setFromObject(gltf.scene, true);
  if (counts.triangleCount === 0 || box.isEmpty()) {
    issues.push({ severity: 'error', code: 'EMPTY_GEOMETRY', message: 'There are no triangles' });
    return { issues, runtime: null, model: null };
  }
  const size = box.getSize(new Vector3());
  if (![...size.toArray(), box.min.y].every(Number.isFinite)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_NUMBERS',
      message: 'Positions or transforms contain values that are not finite',
    });
    return { issues, runtime: null, model: null };
  }

  const imageInfo = (report.info.resources ?? []).filter(({ image }) => image);
  return {
    issues,
    runtime: {
      statistics: {
        ...counts,
        dimensions: { x: round(size.x), y: round(size.y), z: round(size.z) },
        textures: (document.images ?? []).map(({ name, mimeType }, index) => {
          const image = imageInfo.find(({ pointer }) => pointer === `/images/${index}`)?.image;
          return {
            name: name ?? `image-${index}`,
            ...(mimeType && { mimeType }),
            ...(image && { width: image.width, height: image.height }),
          };
        }),
        animations: gltf.animations.map(({ name, duration }) => ({
          name,
          durationSeconds: round(duration),
        })),
      },
      lowestPoint: round(box.min.y),
    },
    model: gltf,
  };
}

function loadWithThree(glb: Uint8Array): Promise<GLTF> {
  const loader = new GLTFLoader();
  // Node.js cannot decode images. The validator has already checked them.
  loader.register(() => ({
    name: 'skip-images',
    loadTexture: () => Promise.resolve(new Texture()),
  }));
  return loader.parseAsync(new Uint8Array(glb).buffer, '');
}

/** The Asset Studio counts the same way: see apps/web/src/models/measure-model.ts. */
function countGeometry(root: Object3D) {
  let vertexCount = 0;
  let triangleCount = 0;
  let meshCount = 0;
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (!('isMesh' in object)) return;
    const { geometry, material } = object as Mesh;
    const vertices = geometry.getAttribute('position').count;
    meshCount += 1;
    vertexCount += vertices;
    triangleCount += (geometry.index?.count ?? vertices) / 3;
    for (const each of [material].flat()) materials.add(each);
  });
  return { vertexCount, triangleCount, meshCount, materialCount: materials.size };
}
