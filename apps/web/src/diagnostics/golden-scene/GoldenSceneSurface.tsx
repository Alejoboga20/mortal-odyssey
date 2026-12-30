import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useGoldenSceneStore } from './golden-scene-store.ts';

const GoldenScene = lazy(() => import('./GoldenScene.tsx'));

/** Beside the panel rather than behind it. */
export default function GoldenSceneSurface() {
  const arePanelsOpen = useGoldenSceneStore((state) => state.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 right-0 ${arePanelsOpen ? 'left-80' : 'left-0'}`}>
      <RenderingSurface>
        <GoldenScene />
      </RenderingSurface>
    </div>
  );
}
