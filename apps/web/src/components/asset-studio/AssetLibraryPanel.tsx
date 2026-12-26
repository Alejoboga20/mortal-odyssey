import type { AssetMetadata } from '@mortal-odyssey/contracts';
import { useState } from 'react';

import { useAssetLibrary } from '../../hooks/use-asset-library.ts';
import { assetUrl } from '../../services/asset-library.ts';
import { useAssetStudioStore } from '../../stores/asset-studio-store.ts';
import { PageLink } from '../PageLink.tsx';
import { Button } from '../ui/button.tsx';

const FIELD = 'h-8 w-full rounded-lg border bg-background px-2 text-sm';
const ALL = '';

export function AssetLibraryPanel() {
  const refresh = useAssetLibrary();
  const library = useAssetStudioStore((state) => state.library);
  const selectedId = useAssetStudioStore((state) => state.selectedId);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);

  const assets = library.status === 'ready' ? library.assets : [];
  const categories = [...new Set(assets.map((asset) => asset.category))].sort();
  const words = search.toLowerCase().split(/\s+/);
  const visible = assets.filter(
    (asset) =>
      (category === ALL || asset.category === category) &&
      words.every((word) => `${asset.id} ${asset.name}`.toLowerCase().includes(word)),
  );
  const isUnknown =
    library.status === 'ready' && selectedId && !assets.some(({ id }) => id === selectedId);

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-medium">Asset Studio</h1>
        <p className="text-sm text-muted-foreground">Asset inspection (development only)</p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
      </header>

      <div className="flex flex-col gap-2">
        <input
          type="search"
          aria-label="Search assets"
          placeholder="Search"
          className={FIELD}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
        <select
          aria-label="Category"
          className={FIELD}
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
          }}
        >
          <option value={ALL}>All categories</option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <Button variant="outline" onClick={refresh}>
          Refresh
        </Button>
      </div>

      {library.status === 'loading' && <p className="text-sm">Loading library…</p>}
      {library.status === 'failed' && (
        <p role="alert" className="text-sm">
          {library.message}
        </p>
      )}
      {library.status === 'ready' &&
        library.problems.map((problem) => (
          <p key={problem} role="alert" className="text-sm break-words whitespace-pre-wrap">
            {problem}
          </p>
        ))}
      {isUnknown && (
        <p role="alert" className="text-sm break-words">
          No asset is registered as &quot;{selectedId}&quot;.
        </p>
      )}

      {library.status === 'ready' && (
        <ul aria-label="Assets" className="flex flex-col gap-2">
          {visible.map((asset) => (
            <li key={asset.id}>
              <AssetButton asset={asset} isSelected={asset.id === selectedId} />
            </li>
          ))}
          {visible.length === 0 && (
            <li className="text-sm">
              {assets.length === 0 ? 'The library is empty.' : 'No asset matches.'}
            </li>
          )}
        </ul>
      )}
    </>
  );
}

function AssetButton({ asset, isSelected }: { asset: AssetMetadata; isSelected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      className="flex w-full items-center gap-3 rounded-lg border p-2 text-left text-sm hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-muted"
      onClick={() => {
        useAssetStudioStore.getState().select(asset.id);
        window.history.replaceState(null, '', `?asset=${asset.id}`);
      }}
    >
      {/* A new version of the file gets a new address. */}
      <Preview key={asset.sha256} asset={asset} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{asset.name}</span>
        <span className="truncate text-muted-foreground">{asset.category}</span>
        {asset.issues.length > 0 && <span>{describeIssues(asset)}</span>}
      </span>
    </button>
  );
}

function describeIssues({ issues }: AssetMetadata) {
  const errors = issues.filter(({ severity }) => severity === 'error').length;
  return errors > 0 ? `${errors} errors` : `${issues.length} warnings`;
}

function Preview({ asset }: { asset: AssetMetadata }) {
  const [hasFailed, setHasFailed] = useState(false);
  if (!asset.previewPath || hasFailed) {
    return (
      <span className="flex size-16 shrink-0 items-center justify-center rounded border text-center text-xs text-muted-foreground">
        No preview
      </span>
    );
  }
  return (
    <img
      src={`${assetUrl(asset.previewPath)}?v=${asset.sha256.slice(0, 8)}`}
      alt={`Preview of ${asset.name}`}
      loading="lazy"
      className="size-16 shrink-0 rounded"
      onError={() => {
        setHasFailed(true);
      }}
    />
  );
}
