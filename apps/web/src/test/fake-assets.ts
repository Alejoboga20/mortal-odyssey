import type { AssetManifest, AssetMetadata } from '@mortal-odyssey/contracts';
import { vi } from 'vitest';

import manifest from '../../public/assets/manifest.json';

/** The committed models, as data URLs by path. */
const models = import.meta.glob<string>('../../public/assets/models/**/*.glb', {
  eager: true,
  query: '?url&inline',
  import: 'default',
});

export const committedManifest = manifest as AssetManifest;

export function committedAsset(id: string): AssetMetadata {
  const asset = committedManifest.assets.find((each) => each.id === id);
  if (!asset) throw new Error(`There is no committed asset "${id}"`);
  return asset;
}

/** Serves the committed assets, like the development server. `changes` replaces answers. */
export function stubAssetFiles(changes: Record<string, () => Response> = {}): void {
  vi.stubGlobal('fetch', (url: string) => Promise.resolve((changes[url] ?? answer(url))()));
}

function answer(url: string): () => Response {
  if (url === '/assets/manifest.json') return () => Response.json(manifest);
  const content = models[`../../public${url}`];
  if (!content) return applicationPage;
  const bytes = Uint8Array.from(atob(content.split(',')[1] ?? ''), (byte) => byte.charCodeAt(0));
  return () => new Response(bytes);
}

/** What Vite answers for a file that does not exist. */
export const applicationPage = () =>
  new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
