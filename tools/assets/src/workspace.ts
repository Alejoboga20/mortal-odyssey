import path from 'node:path';

import type { Definition } from './definitions.ts';

/** Where everything lives. Tests use a temporary root. */
export interface Workspace {
  readonly root: string;
  /** What each asset is: written by people. Next to it, how it was built: written by the tools. */
  readonly metadata: string;
  readonly sourceModels: string;
  /** Everything in here is served to browsers. */
  readonly publicAssets: string;
  readonly manifest: string;
  readonly generators: string;
  /** Images for reviews. Ignored by Git. */
  readonly review: string;
}

const toolsDirectory = path.join(import.meta.dirname, '..');
export const blenderEntryPoint = path.join(toolsDirectory, 'blender/run.py');
export const repositoryRoot = path.join(toolsDirectory, '../..');

export function createWorkspace(root: string = repositoryRoot): Workspace {
  const publicAssets = path.join(root, 'apps/web/public/assets');
  return {
    root,
    metadata: path.join(root, 'assets/source/metadata'),
    sourceModels: path.join(root, 'assets/source/models'),
    publicAssets,
    manifest: path.join(publicAssets, 'manifest.json'),
    // Generators are code of this package, whatever the workspace.
    generators: path.join(toolsDirectory, 'blender/generators'),
    review: path.join(root, 'tools/assets/output'),
  };
}

/** Resolves a path and rejects anything that would leave the directory. */
export function resolveInside(directory: string, relative: string): string {
  const resolved = path.resolve(directory, relative);
  if (!resolved.startsWith(path.resolve(directory) + path.sep)) {
    throw new Error(`"${relative}" is outside ${directory}`);
  }
  return resolved;
}

export interface AssetPaths {
  readonly buildRecord: string;
  readonly blend: string;
  readonly glb: string;
  readonly preview: string;
  readonly icon: string;
  /** What the last validation found, for assets that wait for a review. */
  readonly validation: string;
  /** Relative to the manifest, with forward slashes. */
  readonly runtimePath: string;
  readonly previewPath: string;
  readonly iconPath: string;
  readonly review: string;
}

/** Every path follows from the category and the identifier, so assets cannot collide. */
export function assetPaths(
  workspace: Workspace,
  { id, category }: Pick<Definition, 'id' | 'category'>,
): AssetPaths {
  const runtimePath = `models/${category}/${id}.glb`;
  const previewPath = `previews/${category}/${id}.png`;
  const iconPath = `icons/${category}/${id}.png`;
  return {
    buildRecord: resolveInside(workspace.metadata, `${category}/${id}.build.json`),
    blend: resolveInside(workspace.sourceModels, `${category}/${id}.blend`),
    glb: resolveInside(workspace.publicAssets, runtimePath),
    preview: resolveInside(workspace.publicAssets, previewPath),
    icon: resolveInside(workspace.publicAssets, iconPath),
    validation: resolveInside(workspace.metadata, `${category}/${id}.validation.json`),
    runtimePath,
    previewPath,
    iconPath,
    review: resolveInside(workspace.review, id),
  };
}
