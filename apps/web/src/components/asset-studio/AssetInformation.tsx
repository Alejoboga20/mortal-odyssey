import type { AssetDimensions, AssetMetadata } from '@mortal-odyssey/contracts';

import type { ModelMetrics } from '../../models/measure-model.ts';
import { assetUrl } from '../../services/asset-library.ts';
import { useAssetStudioStore } from '../../stores/asset-studio-store.ts';
import { StatusRow } from '../StatusRow.tsx';

const UNKNOWN = 'unknown';
const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
const formatSize = ({ x, y, z }: AssetDimensions) => `${x} × ${y} × ${z}`;

const METRICS: [string, (metrics: ModelMetrics) => string][] = [
  ['Vertices', ({ vertexCount }) => String(vertexCount)],
  ['Triangles', ({ triangleCount }) => String(triangleCount)],
  ['Meshes', ({ meshCount }) => String(meshCount)],
  ['Materials', ({ materialCount }) => String(materialCount)],
  ['Size, m', ({ dimensions }) => formatSize(dimensions)],
];

export function AssetInformation({ asset }: { asset: AssetMetadata }) {
  const { runtime, source, provenance, issues, review, equipped, iconPath } = asset;
  const textures = runtime?.textures.map(
    ({ name, width, height }) => `${name} (${width && height ? `${width} × ${height}` : UNKNOWN})`,
  );
  return (
    <>
      <section aria-label="Asset">
        {/* Leaves room for the full-screen button. */}
        <h2 className="pr-10 font-medium break-words">{asset.name}</h2>
        {asset.description && (
          <p className="pr-10 text-sm text-muted-foreground">{asset.description}</p>
        )}
        {iconPath && (
          <img
            className="my-2 size-24 rounded-lg border bg-muted"
            alt={`Icon of ${asset.name}`}
            src={`${assetUrl(iconPath)}?v=${asset.sha256}`}
          />
        )}
        {review && (
          <StatusRow label="Artistic review" value={`${review.status} (${review.reference})`} />
        )}
        <StatusRow label="Identifier" value={asset.id} />
        <StatusRow label="Category" value={asset.category} />
        <StatusRow label="File size" value={formatBytes(asset.fileSizeBytes)} />
        <StatusRow label="Textures" value={textures ? textures.join(', ') || 'none' : UNKNOWN} />
        <StatusRow
          label="Animations"
          value={
            runtime ? runtime.animations.map(({ name }) => name).join(', ') || 'none' : UNKNOWN
          }
        />
        {asset.rig && <StatusRow label="Rig" value={asset.rig} />}
        {asset.attachment && <StatusRow label="Held by" value={asset.attachment} />}
        {equipped && (
          <StatusRow label="Triangles with equipment" value={String(equipped.triangleCount)} />
        )}
        <StatusRow label="Blender" value={asset.blenderVersion ?? UNKNOWN} />
        <StatusRow label="Generator" value={asset.generator ?? 'none'} />
        <StatusRow label="Origin" value={provenance.origin} />
        <StatusRow label="Licence" value={provenance.license} />
      </section>

      <section aria-label="Validation" className="flex flex-col gap-1 text-sm">
        <StatusRow
          label="Validation"
          value={
            issues.some(({ severity }) => severity === 'error')
              ? 'failed'
              : issues.length > 0
                ? 'passed with warnings'
                : 'passed'
          }
        />
        {issues.map(({ severity, code, message }) => (
          <p key={code + message} className="break-words">
            {severity} {code}: {message}
          </p>
        ))}
      </section>

      <MetricsTable expected={runtime} />

      {source && (
        <section aria-label="Blender source">
          <h3 className="text-sm font-medium">Blender source, before export</h3>
          <StatusRow label="Source vertices" value={String(source.vertexCount)} />
          <StatusRow label="Source polygons" value={String(source.polygonCount)} />
          <StatusRow label="Source triangles" value={String(source.triangleCount)} />
        </section>
      )}
    </>
  );
}

/** Compares what the pipeline measured with what this browser loaded. */
function MetricsTable({ expected }: { expected: ModelMetrics | undefined }) {
  const model = useAssetStudioStore((state) => state.model);
  const loaded = model.status === 'ready' ? model.metrics : null;
  return (
    <table aria-label="Geometry" className="w-full text-sm">
      <thead>
        <tr className="border-b text-left *:py-2 *:font-medium">
          <th>Geometry</th>
          <th>Manifest</th>
          <th>Loaded here</th>
        </tr>
      </thead>
      <tbody>
        {METRICS.map(([label, read]) => {
          const recorded = expected ? read(expected) : UNKNOWN;
          const observed = loaded ? read(loaded) : 'not loaded';
          const isDifferent = expected && loaded && recorded !== observed;
          return (
            <tr key={label} className="border-b *:py-2 *:pr-2 *:font-normal">
              <th scope="row" className="text-left">
                {label}
              </th>
              <td>{recorded}</td>
              <td>
                {observed}
                {isDifferent && <strong> (differs)</strong>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
