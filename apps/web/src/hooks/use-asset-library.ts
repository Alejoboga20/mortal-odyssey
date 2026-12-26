import { useEffect, useState } from 'react';

import { fetchAssetLibrary } from '../services/asset-library.ts';
import { useAssetStudioStore } from '../stores/asset-studio-store.ts';

/** Loads the manifest while mounted. Returns a function that loads it, and the model, again. */
export function useAssetLibrary(): () => void {
  const [requests, setRequests] = useState(0);
  const { setLibrary, failLibrary } = useAssetStudioStore.getState();

  useEffect(() => {
    const controller = new AbortController();
    fetchAssetLibrary(controller.signal).then(setLibrary, (error: unknown) => {
      if (controller.signal.aborted) return;
      failLibrary(error instanceof Error ? error.message : String(error));
    });
    return () => {
      controller.abort();
    };
  }, [requests, setLibrary, failLibrary]);

  return () => {
    setRequests(requests + 1);
  };
}
