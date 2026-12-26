import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  ASSET_MANIFEST_VERSION,
  assetManifestSchema,
  type AssetIssue,
  type AssetManifest,
  type AssetMetadata,
} from '@mortal-odyssey/contracts';

import {
  buildRecordSchema,
  generatorFile,
  type BuildRecord,
  type Definition,
} from './definitions.ts';
import { readIfExists, sha256, toJson } from './files.ts';
import { inspectGlb, type GlbInspection } from './inspect-glb.ts';
import { assetPaths, type Workspace } from './workspace.ts';

const GROUND_TOLERANCE = 0.001;

/** Compares an inspected file with its specification. */
export function checkExpectations(
  { expected, budgets }: Definition,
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
  for (const [name, actual, limit] of [
    ['triangles', statistics.triangleCount, budgets?.maxTriangles],
    ['materials', statistics.materialCount, budgets?.maxMaterials],
    ['bytes', glbSize, budgets?.maxFileSizeBytes],
  ] as const) {
    if (limit !== undefined && actual > limit) {
      report('warning', 'OVER_BUDGET', `${actual} ${name}, the budget of this asset is ${limit}`);
    }
  }
  return issues;
}

export async function validateGlb(definition: Definition, glb: Uint8Array) {
  const { issues, runtime } = await inspectGlb(glb);
  if (runtime) issues.push(...checkExpectations(definition, glb.byteLength, runtime));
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
  const { generator } = definition;
  if (record && record.glbSha256 !== hash) {
    const message = 'The GLB is not the one that was exported. Generate or export it again';
    issues.push({ severity: 'error', code: 'MODIFIED_GLB', message });
  }
  if (generator) {
    if (!record || !existsSync(paths.blend)) {
      const message = 'The .blend or the build record is missing. Generate the asset again';
      issues.push({ severity: 'error', code: 'INCOMPLETE_SOURCE', message });
    } else if (record.generatorSha256 !== generatorHash(workspace, generator)) {
      const message = 'The generator has changed since. Generate the asset again';
      issues.push({ severity: 'error', code: 'OUTDATED', message });
    }
  }
  // Without a record nothing links a preview to a model, as with external assets.
  const hasPreview =
    existsSync(paths.preview) && (record === null || record.previewGlbSha256 === hash);
  if (!hasPreview) {
    const message = 'There is no preview of the current model';
    issues.push({ severity: 'warning', code: 'NO_PREVIEW', message });
  }

  const { id, name, category, description, provenance } = definition;
  return {
    id,
    name,
    category,
    ...(description && { description }),
    format: 'glb',
    runtimePath: paths.runtimePath,
    ...(hasPreview && { previewPath: paths.previewPath }),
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

export const generatorHash = (workspace: Workspace, generator: string) =>
  sha256(readFileSync(generatorFile(workspace, generator)));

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
  return {
    manifest: assetManifestSchema.parse({ version: ASSET_MANIFEST_VERSION, assets }),
    missing,
  };
}

export function writeManifest(workspace: Workspace, manifest: AssetManifest): void {
  mkdirSync(path.dirname(workspace.manifest), { recursive: true });
  writeFileSync(workspace.manifest, toJson(manifest));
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
  const registered = new Set(
    definitions.flatMap((definition) => {
      const { runtimePath, previewPath } = assetPaths(workspace, definition);
      return [runtimePath, previewPath];
    }),
  );
  for (const file of globSync('{models,previews}/**/*.*', { cwd: workspace.publicAssets }).sort()) {
    const relative = file.split(path.sep).join('/');
    if (!registered.has(relative) && !relative.endsWith('.gitkeep')) {
      problems.push(`${relative} is served to browsers but belongs to no registered asset`);
    }
  }
  return problems;
}
