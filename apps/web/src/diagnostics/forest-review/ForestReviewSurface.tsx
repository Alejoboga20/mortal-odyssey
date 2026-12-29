import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useForestReviewStore } from './forest-review-store.ts';

const ForestReviewScene = lazy(() => import('./ForestReviewScene.tsx'));

/** Beside the panel rather than behind it. */
export default function ForestReviewSurface() {
  const arePanelsOpen = useForestReviewStore((state) => state.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 right-0 ${arePanelsOpen ? 'left-80' : 'left-0'}`}>
      <RenderingSurface>
        <ForestReviewScene />
      </RenderingSurface>
    </div>
  );
}
