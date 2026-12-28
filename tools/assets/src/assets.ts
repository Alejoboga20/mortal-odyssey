import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  ASSET_MANIFEST_VERSION,
  assetManifestSchema,
  type AssetIssue,
  type AssetManifest,
  type AssetMetadata,
} from '@mortal-odyssey/contracts';

import { version as validatorVersion } from 'gltf-validator';
import { Box3, Raycaster, REVISION, Vector3 } from 'three';

import { CATEGORY_BUDGETS } from './budgets.ts';
import {
  buildRecordSchema,
  generatorFile,
  type BuildRecord,
  type Definition,
} from './definitions.ts';
import { AssetError } from './errors.ts';
import { readIfExists, sha256, toJson } from './files.ts';
import { inspectGlb, type GlbInspection } from './inspect-glb.ts';
import { iconProblem } from './png.ts';
import { checkRig, readRig } from './rig.ts';
import { assetPaths, type Workspace } from './workspace.ts';

const GROUND_TOLERANCE = 0.001;
const LANDMARK_TOLERANCE = 0.05;

/** Compares an inspected file with its specification. */
export function checkExpectations(
  { category, expected, budgets }: Definition,
  glbSize: number,
  { statistics, lowestPoint }: NonNullable<GlbInspection['runtime']>,
): AssetIssue[] {
  const issues: AssetIssue[] = [];
  const report = (severity: AssetIssue['severity'], code: string, message: string) =>
    issues.push({ severity, code, message });

  for (const axis of ['x', 'y', 'z'] as const) {
    const actual = statistics.dimensions[axis];
    const wanted = expected.dimensions[axis];
    if (Math.abs(actual - wanted) > expected.tolerance) {
      const message = `Size along ${axis} is ${actual} m, expected ${wanted} m. Check size, units and orientation`;
      report('error', 'UNEXPECTED_DIMENSIONS', message);
    }
  }
  if (expected.placement === 'ground' && Math.abs(lowestPoint) > GROUND_TOLERANCE) {
    const message = `The lowest point is at ${lowestPoint} m, expected 0`;
    report('error', 'NOT_ON_GROUND', message);
  }
  const animations = statistics.animations.map(({ name }) => name);
  if (animations.toSorted().join() !== expected.animations.toSorted().join()) {
    const message = `Animations are [${animations.join(', ')}], expected [${expected.animations.join(', ')}]`;
    report('error', 'UNEXPECTED_ANIMATIONS', message);
  }
  const usual = CATEGORY_BUDGETS[category];
  for (const [name, actual, limit] of [
    ['triangles', statistics.triangleCount, budgets?.maxTriangles ?? usual?.triangles.limit],
    ['materials', statistics.materialCount, budgets?.maxMaterials ?? usual?.materials],
    ['bytes', glbSize, budgets?.maxFileSizeBytes],
  ] as const) {
    if (limit !== undefined && actual > limit) {
      report('warning', 'OVER_BUDGET', `${actual} ${name}, the budget of this asset is ${limit}`);
    }
  }
  return issues;
}

/** Compares origin, orientation and skeleton with the specification. */
export function checkStructure(
  { expected: { placement, landmarks, rig: rigId } }: Definition,
  { scene, animations }: NonNullable<GlbInspection['model']>,
): AssetIssue[] {
  const issues: AssetIssue[] = [];
  const report = (code: string, message: string) =>
    issues.push({ severity: 'error', code, message });

  if (placement === 'surface') {
    const down = new Raycaster(new Vector3(0, 10, 0), new Vector3(0, -1, 0));
    const [hit] = down.intersectObject(scene, true);
    if (!hit || Math.abs(hit.point.y) > GROUND_TOLERANCE) {
      const found = hit ? `at ${hit.point.y} m` : 'missing';
      report('NOT_ON_SURFACE', `The surface at the origin is ${found}, expected at 0`);
    }
  }
  if (placement === 'grip') {
    const box = new Box3().setFromObject(scene, true);
    if (!box.containsPoint(new Vector3())) {
      report('ORIGIN_OUTSIDE', 'The origin is outside the item, so a socket cannot hold it there');
    }
  }
  for (const { node, at } of landmarks) {
    const object = scene.getObjectByName(node);
    if (!object) {
      report('MISSING_NODE', `There is no "${node}"`);
      continue;
    }
    const box = new Box3().setFromObject(object, true);
    const middle = box.isEmpty()
      ? object.getWorldPosition(new Vector3())
      : box.getCenter(new Vector3());
    if (middle.distanceTo(new Vector3(at.x, at.y, at.z)) > LANDMARK_TOLERANCE) {
      const found = middle.toArray().map((value) => value.toFixed(2));
      const message = `The middle of "${node}" is at (${found.join(', ')}). Check orientation and origin`;
      report('MISPLACED_NODE', message);
    }
  }
  if (rigId) {
    const rig = readRig(rigId);
    if (rig) issues.push(...checkRig(rig, scene, animations));
    else report('UNKNOWN_RIG', `There is no blender/rigs/${rigId}.json`);
  }
  return issues;
}

export async function validateGlb(definition: Definition, glb: Uint8Array) {
  const { issues, runtime, model } = await inspectGlb(glb);
  if (runtime) issues.push(...checkExpectations(definition, glb.byteLength, runtime));
  if (model) issues.push(...checkStructure(definition, model));
  return { issues, runtime };
}

export function readBuildRecord(file: string): BuildRecord | null {
  const content = readIfExists(file);
  return content && buildRecordSchema.parse(JSON.parse(content.toString('utf8')));
}

export function writeBuildRecord(file: string, record: BuildRecord): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, toJson(record));
}

export const hasErrors = (issues: readonly AssetIssue[]) =>
  issues.some(({ severity }) => severity === 'error');

/** Validates the files of an asset together with their records. Null when there is no GLB. */
export async function describeAsset(
  workspace: Workspace,
  definition: Definition,
): Promise<AssetMetadata | null> {
  const paths = assetPaths(workspace, definition);
  const glb = readIfExists(paths.glb);
  if (!glb) return null;

  const { issues, runtime } = await validateGlb(definition, glb);
  const hash = sha256(glb);
  const record = readBuildRecord(paths.buildRecord);
  const { generator, parameters } = definition;
  if (record && record.glbSha256 !== hash) {
    const message = 'The GLB is not the one that was exported. Generate or export it again';
    issues.push({ severity: 'error', code: 'MODIFIED_GLB', message });
  }
  if (generator) {
    if (!record || !existsSync(paths.blend)) {
      const message = 'The .blend or the build record is missing. Generate the asset again';
      issues.push({ severity: 'error', code: 'INCOMPLETE_SOURCE', message });
    } else if (record.generatorSha256 !== generatorHash(workspace, generator, parameters)) {
      const message = 'The generator has changed since. Generate the asset again';
      issues.push({ severity: 'error', code: 'OUTDATED', message });
    }
  }
  // Without a record nothing links a preview to a model, as with external assets.
  const hasPreview =
    existsSync(paths.preview) &&
    (record === null || record.previewGlbSha256 === previewHash(workspace, definition, hash));
  if (!hasPreview) {
    const message = 'There is no preview of the current model';
    issues.push({ severity: 'warning', code: 'NO_PREVIEW', message });
  }

  const icon = definition.icon ? readIfExists(paths.icon) : null;
  if (definition.icon) {
    const problem = icon && iconProblem(icon);
    if (!icon || (record && record.iconGlbSha256 !== hash)) {
      const message = 'There is no icon of the current model';
      issues.push({ severity: 'warning', code: 'NO_ICON', message });
    } else if (problem) {
      issues.push({ severity: 'error', code: 'INVALID_ICON', message: problem });
    }
  }
  const hasIcon = icon && !issues.some(({ code }) => /^(?:NO|INVALID)_ICON$/.test(code));

  const { id, name, category, description, provenance, attachment, equipment, review } = definition;
  return {
    id,
    name,
    category,
    ...(description && { description }),
    format: 'glb',
    runtimePath: paths.runtimePath,
    ...(hasPreview && { previewPath: paths.previewPath }),
    ...(hasIcon && { iconPath: paths.iconPath }),
    ...(definition.expected.rig && { rig: definition.expected.rig }),
    ...(attachment && { attachment }),
    ...(equipment && { equipment }),
    ...(parameters && { parameters }),
    ...(review && { review }),
    fileSizeBytes: glb.byteLength,
    sha256: hash,
    ...(runtime && { runtime: runtime.statistics }),
    ...(record && { source: record.source }),
    provenance,
    ...(generator && { generator }),
    ...(record && { blenderVersion: record.blenderVersion }),
    issues,
  };
}

/** Of everything that a definition decides about how the asset is made. */
export function generatorHash(
  workspace: Workspace,
  generator: string,
  parameters?: Definition['parameters'],
): string {
  const code = readFileSync(generatorFile(workspace, generator));
  return sha256(parameters ? sha256(code) + JSON.stringify(parameters) : code);
}

/** The GLB files of the default equipment. An identifier is unique, whatever its category. */
export function equipmentFiles(workspace: Workspace, { id, equipment = [] }: Definition) {
  const models = path.join(workspace.publicAssets, 'models');
  return equipment.map(({ socket, asset }) => {
    const [file] = globSync(`*/${asset}.glb`, { cwd: models });
    if (!file)
      throw new AssetError(`${id} carries "${asset}", which has no GLB. Generate it first`);
    return { socket, glb: path.join(models, file) };
  });
}

/** Identifies what a preview shows: the model and what it carries. */
export function previewHash(workspace: Workspace, definition: Definition, glbHash: string): string {
  if (!definition.equipment?.length) return glbHash;
  const items = equipmentFiles(workspace, definition).map(({ glb }) => sha256(readFileSync(glb)));
  return sha256([glbHash, ...items].join());
}

/** Adds the totals of a character with its equipment, and checks that everything fits. */
function addEquipped(asset: AssetMetadata, assets: readonly AssetMetadata[]): void {
  if (!asset.equipment || !asset.runtime) return;
  const total = {
    triangleCount: asset.runtime.triangleCount,
    meshCount: asset.runtime.meshCount,
  };
  for (const { socket, asset: id } of asset.equipment) {
    const item = assets.find((each) => each.id === id);
    if (item?.attachment !== socket) {
      const message = `"${id}" is not registered as an item for ${socket}`;
      asset.issues.push({ severity: 'error', code: 'UNSUITABLE_EQUIPMENT', message });
    }
    total.triangleCount += item?.runtime?.triangleCount ?? 0;
    total.meshCount += item?.runtime?.meshCount ?? 0;
  }
  asset.equipped = total;
  const limit = CATEGORY_BUDGETS[asset.category]?.triangles.limit;
  if (limit !== undefined && total.triangleCount > limit) {
    const message = `${total.triangleCount} triangles with equipment, the budget is ${limit}`;
    asset.issues.push({ severity: 'warning', code: 'OVER_BUDGET', message });
  }
}

export async function buildManifest(
  workspace: Workspace,
  definitions: readonly Definition[],
): Promise<{ manifest: AssetManifest; missing: Definition[] }> {
  const assets: AssetMetadata[] = [];
  const missing: Definition[] = [];
  for (const definition of definitions) {
    const asset = await describeAsset(workspace, definition);
    if (asset) assets.push(asset);
    else missing.push(definition);
  }
  for (const asset of assets) addEquipped(asset, assets);
  return {
    manifest: assetManifestSchema.parse({ version: ASSET_MANIFEST_VERSION, assets }),
    missing,
  };
}

export function writeManifest(workspace: Workspace, manifest: AssetManifest): void {
  mkdirSync(path.dirname(workspace.manifest), { recursive: true });
  writeFileSync(workspace.manifest, toJson(manifest));
}

/** What was measured and checked, next to the definition. It never decides about the art. */
export function validationReport(asset: AssetMetadata, { budgets }: Definition) {
  const { id, sha256: glbSha256, fileSizeBytes, runtime, equipped, issues, review } = asset;
  const usual = CATEGORY_BUDGETS[asset.category];
  const target = usual?.triangles.target;
  const limit = budgets?.maxTriangles ?? usual?.triangles.limit;
  const triangles = equipped?.triangleCount ?? runtime?.triangleCount;
  return {
    asset: id,
    glbSha256,
    tools: { gltfValidator: validatorVersion(), three: REVISION },
    technicalValidation: hasErrors(issues) ? 'failed' : issues.length > 0 ? 'warnings' : 'passed',
    issues,
    fileSizeBytes,
    measured: runtime,
    ...(equipped && { equipped }),
    triangleBudget: {
      measured: triangles,
      target,
      limit,
      isWithinTarget: triangles !== undefined && target !== undefined && triangles <= target,
    },
    artisticReview: review,
  };
}

function* validationReports(
  workspace: Workspace,
  definitions: readonly Definition[],
  manifest: AssetManifest,
) {
  for (const asset of manifest.assets) {
    const definition = definitions.find(({ id }) => id === asset.id);
    if (!definition?.review) continue;
    const content = toJson(validationReport(asset, definition));
    yield { id: asset.id, file: assetPaths(workspace, definition).validation, content };
  }
}

export function writeValidationReports(
  ...[workspace, definitions, manifest]: Parameters<typeof validationReports>
): void {
  for (const { file, content } of validationReports(workspace, definitions, manifest)) {
    writeFileSync(file, content);
  }
}

/** Problems of the registry as a whole, besides those of each asset. */
export function checkRegistry(
  workspace: Workspace,
  definitions: readonly Definition[],
  { manifest, missing }: Awaited<ReturnType<typeof buildManifest>>,
): string[] {
  const problems = missing.map(({ id }) => `${id}: there is no GLB. Generate or export it`);
  if (readIfExists(workspace.manifest)?.toString('utf8') !== toJson(manifest)) {
    problems.push('manifest.json does not match the assets. Run "pnpm assets:manifest"');
  }
  for (const { id, file, content } of validationReports(workspace, definitions, manifest)) {
    if (readIfExists(file)?.toString('utf8') !== content) {
      problems.push(`${id}: the validation report is outdated. Run "pnpm assets:manifest"`);
    }
  }
  const registered = new Set(
    definitions.flatMap((definition) => {
      const { runtimePath, previewPath, iconPath } = assetPaths(workspace, definition);
      return [runtimePath, previewPath, ...(definition.icon ? [iconPath] : [])];
    }),
  );
  for (const file of globSync('{models,previews,icons}/**/*.*', {
    cwd: workspace.publicAssets,
  }).sort()) {
    const relative = file.split(path.sep).join('/');
    if (!registered.has(relative) && !relative.endsWith('.gitkeep')) {
      problems.push(`${relative} is served to browsers but belongs to no registered asset`);
    }
  }
  return problems;
}
