import { useEffect, useState } from 'react';

import { loadModel, type LoadedModel } from '../models/load-model.ts';
import { assetUrl, fetchAssetLibrary } from '../services/asset-library.ts';

export type Models = ReadonlyMap<string, LoadedModel>;

export interface LoadReport {
  /** `loading`, `ready`, or why it failed. */
  readonly status: string;
  /** From the first request until everything can be drawn. */
  readonly milliseconds?: number;
}

/**
 * Loads assets of the registry once each, however often a scene shows them, and frees them when the
 * component goes away. Null until all are there.
 *
 * @param ids Keep the array's identity.
 * @param onReport Must be stable, such as a function outside the component.
 */
export function useModels(
  ids: readonly string[],
  onReport: (report: LoadReport) => void,
): Models | null {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const loaded = new Map<string, LoadedModel>();
    const dispose = () => {
      for (const model of loaded.values()) model.dispose();
    };
    const load = async () => {
      const { assets } = await fetchAssetLibrary(controller.signal);
      await Promise.all(
        ids.map(async (id) => {
          const asset = assets.find((each) => each.id === id);
          if (!asset) throw new Error(`The asset registry has no "${id}"`);
          loaded.set(id, await loadModel(assetUrl(asset.runtimePath), controller.signal));
        }),
      );
    };
    const start = performance.now();
    onReport({ status: 'loading' });
    load().then(
      () => {
        if (controller.signal.aborted) {
          dispose();
          return;
        }
        setModels(loaded);
        onReport({ status: 'ready', milliseconds: performance.now() - start });
      },
      (error: unknown) => {
        const isUnmounted = controller.signal.aborted;
        controller.abort();
        dispose();
        if (isUnmounted) return;
        onReport({ status: `failed: ${error instanceof Error ? error.message : String(error)}` });
      },
    );
    return () => {
      controller.abort();
      setModels(null);
      dispose();
    };
  }, [ids, onReport]);
  return models;
}
