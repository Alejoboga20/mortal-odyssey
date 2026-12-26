import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { assetSourceStatisticsSchema, type AssetIssue } from '@mortal-odyssey/contracts';
import { z } from 'zod';

import {
  generatorHash,
  hasErrors,
  readBuildRecord,
  validateGlb,
  writeBuildRecord,
} from './assets.ts';
import { runBlender, type BlenderJob, type PreviewView, type RunOptions } from './blender.ts';
import type { BuildRecord, Definition } from './definitions.ts';
import { AssetError } from './errors.ts';
import { install, readIfExists, sha256, stripPngNotes, withStagingDirectory } from './files.ts';
import { assetPaths, type Workspace } from './workspace.ts';

const PREVIEW_RESOLUTION = 512;
const PREVIEW_SAMPLES = 48;

const modelReportSchema = z.object({
  blenderVersion: z.string(),
  source: assetSourceStatisticsSchema,
});

export interface ModelResult {
  /** False when the same generator and Blender produced the same model again. */
  hasChanged: boolean;
  issues: AssetIssue[];
}

/**
 * Creates the .blend and the GLB of an asset with its generator, or only the GLB from a .blend
 * made by hand. Files are replaced only after the new GLB passes validation.
 */
export function buildModel(
  workspace: Workspace,
  definition: Definition,
  source: 'generator' | 'blend',
  options: RunOptions,
): Promise<ModelResult> {
  const { id, generator } = definition;
  const paths = assetPaths(workspace, definition);

  return withStagingDirectory(async (staging) => {
    const glbFile = path.join(staging, `${id}.glb`);
    const blendFile = path.join(staging, `${id}.blend`);
    let job: BlenderJob;
    if (source === 'generator') {
      if (!generator)
        throw new AssetError(`${id} has no generator. Use "pnpm assets:export ${id}"`);
      job = { command: 'generate', generator, blend: blendFile, glb: glbFile };
    } else {
      if (generator) {
        const message = `${id} comes from the generator "${generator}". Change that, not the .blend`;
        throw new AssetError(message);
      }
      if (!existsSync(paths.blend)) throw new AssetError(`There is no ${paths.blend}`);
      job = { command: 'export', blend: paths.blend, glb: glbFile };
    }

    const report = modelReportSchema.parse(await runBlender(job, options));
    const glb = readIfExists(glbFile);
    if (!glb) throw new AssetError('Blender exported no GLB');
    const { issues } = await validateGlb(definition, glb);
    if (hasErrors(issues)) {
      const list = issues.map(({ code, message }) => `  ${code}: ${message}`).join('\n');
      throw new AssetError(`The new model is invalid, so nothing was replaced:\n${list}`);
    }

    const previous = readBuildRecord(paths.buildRecord);
    const record: BuildRecord = {
      blenderVersion: report.blenderVersion,
      ...(generator && { generatorSha256: generatorHash(workspace, generator) }),
      glbSha256: sha256(glb),
      ...(previous?.previewGlbSha256 && { previewGlbSha256: previous.previewGlbSha256 }),
      source: report.source,
    };
    const hasChanged =
      !existsSync(paths.glb) ||
      !existsSync(paths.blend) ||
      JSON.stringify(previous) !== JSON.stringify(record);
    // A .blend differs every time it is saved, so an unchanged asset is left alone.
    if (hasChanged) {
      if (source === 'generator') install(blendFile, paths.blend);
      install(glbFile, paths.glb);
      writeBuildRecord(paths.buildRecord, record);
    }
    return { hasChanged, issues };
  });
}

/** Whether the published preview shows the current model. */
export function isPreviewCurrent(workspace: Workspace, definition: Definition): boolean {
  const paths = assetPaths(workspace, definition);
  const record = readBuildRecord(paths.buildRecord);
  return existsSync(paths.preview) && record?.previewGlbSha256 === record?.glbSha256;
}

/**
 * Renders the exported GLB. The perspective becomes the published preview, other views are
 * written to the review folder. Returns the files.
 */
export function renderPreviews(
  workspace: Workspace,
  definition: Definition,
  views: readonly PreviewView[],
  options: RunOptions,
): Promise<string[]> {
  const paths = assetPaths(workspace, definition);
  if (!existsSync(paths.glb)) throw new AssetError(`${definition.id} has no GLB yet`);

  return withStagingDirectory(async (staging) => {
    const staged = views.map((view) => [view, path.join(staging, `${view}.png`)] as const);
    await runBlender(
      {
        command: 'preview',
        glb: paths.glb,
        views: Object.fromEntries(staged),
        resolution: PREVIEW_RESOLUTION,
        samples: PREVIEW_SAMPLES,
      },
      options,
    );
    return staged.map(([view, file]) => {
      const isPublished = view === 'perspective';
      const target = isPublished ? paths.preview : path.join(paths.review, `blender-${view}.png`);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, stripPngNotes(readFileSync(file)));
      const record = readBuildRecord(paths.buildRecord);
      if (isPublished && record) {
        const { source, ...rest } = record;
        const previewGlbSha256 = sha256(readFileSync(paths.glb));
        writeBuildRecord(paths.buildRecord, { ...rest, previewGlbSha256, source });
      }
      return target;
    });
  });
}
