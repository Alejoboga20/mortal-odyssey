import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useAssetStudioStore } from '../../stores/asset-studio-store.ts';

const AssetStudioScene = lazy(() => import('../../scenes/asset-studio/AssetStudioScene.tsx'));

/** Between the panels rather than behind them, so that a framed model is never covered. */
export default function AssetStudioSurface() {
  const arePanelsOpen = useAssetStudioStore((state) => state.view.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 ${arePanelsOpen ? 'inset-x-80' : 'inset-x-0'}`}>
      <RenderingSurface>
        <AssetStudioScene />
      </RenderingSurface>
    </div>
  );
}
