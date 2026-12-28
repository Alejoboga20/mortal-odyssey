import { z } from 'zod';

/*
 * The runtime asset manifest: a static file written by tools/assets and read by the browser.
 * It never contains source paths. See docs/ASSET_PIPELINE.md.
 */

const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*';

export const assetIdSchema = z.string().regex(new RegExp(`^${KEBAB}$`), 'must be kebab-case');

const count = z.int().nonnegative();
const metres = z.number().nonnegative();
const publicPath = (folder: string, extension: string) =>
  z
    .string()
    .regex(
      new RegExp(`^${folder}/(?:${KEBAB}/)*${KEBAB}\\.${extension}$`),
      `must be a relative path such as ${folder}/category/name.${extension}`,
    );

/** Axes as in glTF and Three.js: Y is up. */
export const assetDimensionsSchema = z.object({ x: metres, y: metres, z: metres });
export type AssetDimensions = z.infer<typeof assetDimensionsSchema>;

/** Measured in the exported file, after loading it with Three.js. */
export const assetRuntimeStatisticsSchema = z.object({
  vertexCount: count,
  triangleCount: count,
  /** As drawn: an object with two materials counts twice. */
  meshCount: count,
  materialCount: count,
  dimensions: assetDimensionsSchema,
  textures: z.array(
    z.object({
      name: z.string(),
      mimeType: z.string().optional(),
      width: count.optional(),
      height: count.optional(),
    }),
  ),
  animations: z.array(z.object({ name: z.string(), durationSeconds: z.number().nonnegative() })),
});
export type AssetRuntimeStatistics = z.infer<typeof assetRuntimeStatisticsSchema>;

/** Measured in Blender before exporting. Exporting splits vertices, so these differ. */
export const assetSourceStatisticsSchema = z.object({
  objectCount: count,
  vertexCount: count,
  polygonCount: count,
  triangleCount: count,
  materialCount: count,
});
export type AssetSourceStatistics = z.infer<typeof assetSourceStatisticsSchema>;

export const assetProvenanceSchema = z.object({
  origin: z.enum(['generated', 'external']),
  license: z.string().min(1),
  author: z.string().min(1).optional(),
  sourceUrl: z.url({ protocol: /^https?$/ }).optional(),
  /** The text that the licence requires to be shown. */
  attribution: z.string().min(1).optional(),
  modifications: z.array(z.string().min(1)).optional(),
});
export type AssetProvenance = z.infer<typeof assetProvenanceSchema>;

/** As in the Art Direction Document, such as `socket_hand_r`. */
export const socketNameSchema = z.string().regex(/^socket_[a-z]+(?:_[a-z]+)*$/);

export const assetEquipmentSchema = z.object({ socket: socketNameSchema, asset: assetIdSchema });
export type AssetEquipment = z.infer<typeof assetEquipmentSchema>;

/** The decision of a person. Passing the technical validation never changes it. */
export const assetReviewSchema = z.object({
  /** Entry of the golden collection in the Art Direction Document, such as `GR-01`. */
  reference: z.string().min(1),
  status: z.enum(['pending', 'approved', 'rejected']),
});
export type AssetReview = z.infer<typeof assetReviewSchema>;

export const assetIssueSchema = z.object({
  severity: z.enum(['error', 'warning']),
  code: z.string(),
  message: z.string(),
});
export type AssetIssue = z.infer<typeof assetIssueSchema>;

export const assetMetadataSchema = z.object({
  id: assetIdSchema,
  name: z.string().min(1),
  category: assetIdSchema,
  description: z.string().optional(),
  format: z.literal('glb'),
  /** Relative to the manifest. */
  runtimePath: publicPath('models', 'glb'),
  /** Relative to the manifest. Absent when there is no preview of the current model. */
  previewPath: publicPath('previews', 'png').optional(),
  /** Relative to the manifest. A transparent picture for inventories. */
  iconPath: publicPath('icons', 'png').optional(),
  /** Version of the skeleton that the model was made for. */
  rig: assetIdSchema.optional(),
  /** Where the item belongs on a character. Its axes are those of the socket. */
  attachment: socketNameSchema.optional(),
  /** What a character carries by default. Shown by tools, not a gameplay rule. */
  equipment: z.array(assetEquipmentSchema).optional(),
  /** The model together with its default equipment. */
  equipped: z.object({ triangleCount: count, meshCount: count }).optional(),
  /** What the generator was given, such as a cosmetic seed. */
  parameters: z.record(z.string(), z.unknown()).optional(),
  review: assetReviewSchema.optional(),
  fileSizeBytes: count,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Absent when the file cannot be loaded. */
  runtime: assetRuntimeStatisticsSchema.optional(),
  source: assetSourceStatisticsSchema.optional(),
  provenance: assetProvenanceSchema,
  generator: z.string().optional(),
  blenderVersion: z.string().optional(),
  /** What `pnpm assets:validate` found. Empty when it passed. */
  issues: z.array(assetIssueSchema),
});
export type AssetMetadata = z.infer<typeof assetMetadataSchema>;

export const ASSET_MANIFEST_VERSION = 1;

/** Checks the file as a whole, so that readers can report entries one by one. */
export const assetManifestEnvelopeSchema = z.object({
  version: z.literal(ASSET_MANIFEST_VERSION),
  assets: z.array(z.unknown()),
});

export const assetManifestSchema = assetManifestEnvelopeSchema.extend({
  assets: z.array(assetMetadataSchema),
});
export type AssetManifest = z.infer<typeof assetManifestSchema>;
