import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import {
  assetDimensionsSchema,
  assetEquipmentSchema,
  assetIdSchema,
  assetProvenanceSchema,
  assetReviewSchema,
  assetSourceStatisticsSchema,
  socketNameSchema,
} from '@mortal-odyssey/contracts';
import { z } from 'zod';

import { AssetError } from './errors.ts';
import { resolveInside, type Workspace } from './workspace.ts';

/** `assets/source/metadata/<category>/<id>.json`: the specification of an asset. */
export const definitionSchema = z
  .strictObject({
    id: assetIdSchema,
    name: z.string().min(1),
    category: assetIdSchema,
    description: z.string().optional(),
    /** Module under blender/generators. Without one, the .blend or the GLB is the original. */
    generator: z
      .string()
      .regex(/^[a-z0-9_]+(?:\/[a-z0-9_]+)*$/, 'must be a module path such as diagnostics/column')
      .optional(),
    /** Given to the generator's `build()`, so that one generator can make several assets. */
    parameters: z.record(z.string().regex(/^[a-z_]+$/), z.json()).optional(),
    provenance: assetProvenanceSchema,
    expected: z.strictObject({
      /** In metres, with Y up. Also catches wrong units and orientation. */
      dimensions: assetDimensionsSchema,
      /** Allowed difference per axis, in metres. */
      tolerance: z.number().positive().default(0.01),
      /**
       * Where the origin is. `ground`: where the asset touches the ground. `surface`: the middle of
       * the top of a tile. `grip`: inside an item, where a socket holds it.
       */
      placement: z.enum(['ground', 'surface', 'grip', 'free']),
      animations: z.array(z.string()).default([]),
      /** Skeleton in blender/rigs whose bones and sockets the model must have. */
      rig: assetIdSchema.optional(),
      /** Middle of named parts, with Y up. Proves which side is the front. */
      landmarks: z
        .array(
          z.strictObject({
            node: z.string(),
            at: z.strictObject({ x: z.number(), y: z.number(), z: z.number() }),
          }),
        )
        .default([]),
    }),
    attachment: socketNameSchema.optional(),
    /** Default equipment, by socket. Previews show it, and budgets count it. */
    equipment: z.array(assetEquipmentSchema).optional(),
    /** Moment of a clip that previews show instead of the rest pose. */
    preview: z.strictObject({ clip: z.string(), seconds: z.number().nonnegative() }).optional(),
    /** Asks for an inventory icon: direction towards the camera in Blender's axes, and a turn. */
    icon: z
      .strictObject({
        direction: z.tuple([z.number(), z.number(), z.number()]),
        roll: z.number(),
      })
      .optional(),
    /** Written by people only: technical validation is not artistic approval. */
    review: assetReviewSchema.optional(),
    /** Limits that replace those of the category in budgets.ts. Exceeding one is a warning. */
    budgets: z
      .strictObject({
        maxTriangles: z.int().positive().optional(),
        maxMaterials: z.int().positive().optional(),
        maxFileSizeBytes: z.int().positive().optional(),
      })
      .optional(),
  })
  .refine(({ provenance }) => provenance.origin === 'generated' || provenance.sourceUrl, {
    message: 'external assets need a sourceUrl',
    path: ['provenance', 'sourceUrl'],
  });
export type Definition = z.infer<typeof definitionSchema>;

/** `<id>.build.json`: how the current files were made. Written by the tools. */
export const buildRecordSchema = z.strictObject({
  blenderVersion: z.string(),
  generatorSha256: z.string().optional(),
  glbSha256: z.string(),
  /** The model that the preview shows. */
  previewGlbSha256: z.string().optional(),
  /** The model that the icon shows. */
  iconGlbSha256: z.string().optional(),
  source: assetSourceStatisticsSchema,
});
export type BuildRecord = z.infer<typeof buildRecordSchema>;

export function loadDefinitions(workspace: Workspace): Definition[] {
  const problems: string[] = [];
  const definitions = new Map<string, Definition>();

  const files = globSync('**/*.json', { cwd: workspace.metadata })
    .filter((file) => !/\.(?:build|validation)\.json$/.test(file))
    .sort();
  for (const file of files) {
    try {
      const json: unknown = JSON.parse(readFileSync(path.join(workspace.metadata, file), 'utf8'));
      const definition = definitionSchema.parse(json);
      const expected = path.join(definition.category, `${definition.id}.json`);
      if (file !== expected) throw new Error(`must be stored as ${expected}`);
      if (definitions.has(definition.id)) throw new Error(`duplicate id "${definition.id}"`);
      if (definition.generator && !existsSync(generatorFile(workspace, definition.generator))) {
        throw new Error(`there is no generator "${definition.generator}"`);
      }
      definitions.set(definition.id, definition);
    } catch (error) {
      const reason = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
      problems.push(`${file}: ${reason}`);
    }
  }
  if (problems.length > 0) {
    throw new AssetError(`Invalid asset definitions:\n${problems.join('\n')}`);
  }
  // By identifier, not by path, and independent of the locale.
  return [...definitions.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

export const generatorFile = (workspace: Workspace, generator: string) =>
  resolveInside(workspace.generators, `${generator}.py`);

export interface Selection {
  ids: readonly string[];
  category?: string | undefined;
  all?: boolean | undefined;
}

/** Only registered assets can be selected. */
export function selectDefinitions(
  definitions: readonly Definition[],
  { ids, category, all }: Selection,
): Definition[] {
  const known = definitions.map(({ id }) => id).join(', ') || 'none';
  const unknown = ids.filter((id) => !definitions.some((definition) => definition.id === id));
  if (unknown.length > 0) {
    throw new AssetError(`Unknown asset: ${unknown.join(', ')}. Registered: ${known}`);
  }
  if (all) return [...definitions];
  const selected = definitions.filter(
    (definition) => ids.includes(definition.id) || definition.category === category,
  );
  if (selected.length === 0) {
    throw new AssetError(`Name an asset, or use --category or --all. Registered: ${known}`);
  }
  return selected;
}
