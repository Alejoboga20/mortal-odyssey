import {
  assetManifestEnvelopeSchema,
  assetMetadataSchema,
  type AssetMetadata,
} from '@mortal-odyssey/contracts';
import { z } from 'zod';

const ASSETS_URL = `${import.meta.env.BASE_URL}assets/`;

export const assetUrl = (path: string) => ASSETS_URL + path;

export interface AssetLibrary {
  assets: AssetMetadata[];
  /** Manifest entries that had to be left out. */
  problems: string[];
}

/** One invalid entry does not hide the others. Rejects when there is no usable manifest. */
export async function fetchAssetLibrary(signal: AbortSignal): Promise<AssetLibrary> {
  const response = await fetch(assetUrl('manifest.json'), { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`The asset manifest answered ${response.status}`);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    // The development server answers unknown files with the application's page.
    throw new Error('There is no valid asset manifest. Run "pnpm assets:manifest"');
  }
  const envelope = assetManifestEnvelopeSchema.safeParse(json);
  if (!envelope.success) {
    throw new Error(`The asset manifest is not supported: ${z.prettifyError(envelope.error)}`);
  }

  const library: AssetLibrary = { assets: [], problems: [] };
  envelope.data.assets.forEach((entry, index) => {
    const result = assetMetadataSchema.safeParse(entry);
    if (!result.success) {
      const { data: id } = z.object({ id: z.string() }).safeParse(entry);
      const name = id ? `"${id.id}"` : `Entry ${index + 1}`;
      library.problems.push(`${name} is invalid: ${z.prettifyError(result.error)}`);
    } else if (library.assets.some(({ id }) => id === result.data.id)) {
      library.problems.push(`"${result.data.id}" is registered twice`);
    } else {
      library.assets.push(result.data);
    }
  });
  return library;
}
