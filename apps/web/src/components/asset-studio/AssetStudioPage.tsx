import { useEffect } from 'react';

import { selectedAsset, useAssetStudioStore } from '../../stores/asset-studio-store.ts';
import { Button } from '../ui/button.tsx';
import { AssetInformation } from './AssetInformation.tsx';
import { AssetLibraryPanel } from './AssetLibraryPanel.tsx';
import { PlaybackControls } from './PlaybackControls.tsx';
import { ViewControls } from './ViewControls.tsx';

const PANEL =
  'absolute inset-y-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none bg-background p-4';

/** Development-only page that inspects the runtime assets. Not part of the game's UI. */
export default function AssetStudioPage() {
  const arePanelsOpen = useAssetStudioStore((state) => state.view.arePanelsOpen);
  const asset = useAssetStudioStore(selectedAsset);
  const { select, updateView, resetCamera } = useAssetStudioStore.getState();

  // The address names the asset, so that a reload, a colleague or a script finds it again.
  useEffect(() => {
    select(new URLSearchParams(window.location.search).get('asset'));
  }, [select]);

  return (
    <>
      <main className={`${PANEL} left-0 border-r ${arePanelsOpen ? '' : 'hidden'}`}>
        <AssetLibraryPanel />
      </main>
      <ModelNotice />
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
        <Button variant="outline" disabled={!asset} onClick={resetCamera}>
          Reset camera
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            updateView({ arePanelsOpen: !arePanelsOpen });
          }}
        >
          {arePanelsOpen ? 'Hide panels' : 'Show panels'}
        </Button>
      </div>
      {arePanelsOpen && (
        <aside aria-label="Selected asset" className={`${PANEL} right-0 border-l`}>
          {asset ? <AssetInformation asset={asset} /> : <h2 className="font-medium">No asset</h2>}
          <PlaybackControls />
          <ViewControls />
        </aside>
      )}
    </>
  );
}

function ModelNotice() {
  const model = useAssetStudioStore((state) => state.model);
  if (model.status !== 'loading' && model.status !== 'failed') return null;
  return (
    <p
      role={model.status === 'failed' ? 'alert' : 'status'}
      className="absolute top-3 left-1/2 max-w-sm -translate-x-1/2 rounded-lg border bg-card p-3 text-sm break-words"
    >
      {model.status === 'failed' ? model.message : 'Loading model…'}
    </p>
  );
}
